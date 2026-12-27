import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pipeline } from 'node:stream';

// `pnpm verify:feature report <ID>` (PAF-408): a read-only server over one `.verify/<ID>/` and the
// trace viewer of the installed playwright-core. Traces hold the test password and sessions, so
// every URL sits under a random token, and nothing tells the browser to reach another host.

// What a run directory may hand out, by the extension of the file after links are followed.
const RUN_TYPES = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  webm: 'video/webm',
  zip: 'application/zip'
};
const VIEWER_TYPES = {
  ...RUN_TYPES,
  js: 'text/javascript; charset=utf-8',
  svg: 'image/svg+xml',
  ttf: 'font/ttf',
  webmanifest: 'application/manifest+json'
};
// Also binds the viewer's service worker: its own requests can reach this server only.
const HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy':
    "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; " +
    "style-src 'self' 'unsafe-inline' data: blob:; object-src 'none'"
};
const LOOPBACK = ['127.0.0.1', 'localhost'];

export class ReportError extends Error {}

export function viewerDir() {
  // playwright-core is a dependency of `playwright`, not of this repository.
  const require = createRequire(import.meta.url);
  const core = createRequire(require.resolve('playwright/package.json')).resolve(
    'playwright-core/package.json'
  );
  return path.join(path.dirname(core), 'lib', 'vite', 'traceViewer');
}

/** A regular file strictly inside `root`, with no dot segment (`.env*`, `..`) before or after links. */
async function findFile(root, segments, types) {
  const hidden = (segment) => segment.startsWith('.');
  if (segments.some((s) => s === '' || hidden(s) || /[/\\\0]/.test(s))) return undefined;
  try {
    const base = await realpath(root);
    const file = await realpath(path.join(base, ...segments));
    const inside = path.relative(base, file);
    if (path.isAbsolute(inside) || inside.split(path.sep).some(hidden)) return undefined;
    const type = types[path.extname(file).slice(1).toLowerCase()];
    const info = await stat(file);
    return type && info.isFile() ? { file, type, size: info.size } : undefined;
  } catch {
    return undefined;
  }
}

/** One satisfiable byte range, `null` for an unsatisfiable one, `undefined` to send everything. */
function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (match[1] === '' && match[2] === '')) return undefined;
  const [, first, last] = match;
  if (first !== '' && last !== '' && Number(last) < Number(first)) return undefined;
  const start = first === '' ? Math.max(0, size - Number(last)) : Number(first);
  const end = first === '' || last === '' ? size - 1 : Math.min(Number(last), size - 1);
  return start <= end ? { start, end } : null;
}

function send(response, status, body = '', headers = {}) {
  response.writeHead(status, {
    ...HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...headers
  });
  response.end(response.req.method === 'HEAD' ? undefined : body);
}

export function sendFile(request, response, { file, type, size }) {
  if (response.destroyed) return;
  const range = request.method === 'GET' ? byteRange(request.headers.range, size) : undefined;
  if (range === null) {
    send(response, 416, '', { 'Content-Range': 'bytes */' + size });
    return;
  }
  response.writeHead(range ? 206 : 200, {
    ...HEADERS,
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Content-Length': range ? range.end - range.start + 1 : size,
    ...(range ? { 'Content-Range': `bytes ${range.start}-${range.end}/${size}` } : {})
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  // A browser drops video requests as it seeks; pipeline closes the file either way. It can throw
  // before it listens for errors, so the stream gets its own listener first.
  const stream = createReadStream(file, range ?? {});
  stream.on('error', () => response.destroy());
  pipeline(stream, response, () => {});
}

/** Relative `/` paths of the regular files below `dir`; links and dot entries are left out. */
async function walk(dir, prefix = '') {
  let entries;
  try {
    entries = await readdir(path.join(dir, prefix), { withFileTypes: true });
  } catch {
    return [];
  }
  const found = [];
  for (const entry of entries.sort((a, b) =>
    a.name.localeCompare(b.name, 'en', { numeric: true })
  )) {
    if (entry.name.startsWith('.')) continue;
    const name = prefix + entry.name;
    if (entry.isDirectory()) found.push(...(await walk(dir, name + '/')));
    else if (entry.isFile()) found.push(name);
  }
  return found;
}

const escape = (value) => value.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);
const url = (name) => name.split('/').map(encodeURIComponent).join('/');

/** `viewer` is false on a network address: a service worker needs HTTPS or localhost. */
async function indexPage({ dir, id, token }, viewer) {
  const groups = new Map();
  for (const name of await walk(dir, 'runs/')) {
    const folder = path.posix.dirname(name);
    const label = path.posix.basename(name);
    let item;
    if (name.endsWith('.webm'))
      item = `<figure><video controls preload="metadata" src="${url(name)}"></video>`;
    else if (/\.(?:png|jpg)$/.test(name))
      item = `<figure><a href="${url(name)}"><img loading="lazy" src="${url(name)}" alt=""></a>`;
    else if (name.endsWith('.zip')) {
      const open = 'viewer/index.html?trace=' + encodeURIComponent(`/${token}/${url(name)}`);
      item =
        '<figure class="trace">' +
        (viewer ? `<a href="${open}">Open in trace viewer</a> · ` : '') +
        `<a href="${url(name)}" download>Download</a>`;
    } else continue;
    if (!groups.has(folder)) groups.set(folder, []);
    groups.get(folder).push(item + `<figcaption>${escape(label)}</figcaption></figure>`);
  }
  const report = (await findFile(dir, ['report.html'], RUN_TYPES))
    ? '<p><a href="report.html">Report</a></p>'
    : '<p>No report.html yet.</p>';
  const note = viewer
    ? ''
    : '<p>The trace viewer needs HTTPS or localhost: here, download a trace and open it with ' +
      '<code>pnpm exec playwright show-trace</code>, or use the 127.0.0.1 URL on the serving machine.</p>';
  const sections = [...groups].map(
    ([folder, items]) => `<h2>${escape(folder)}</h2><div>${items.join('')}</div>`
  );
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<title>${escape(id)} runs</title><style>` +
    'body{font-family:system-ui;margin:16px}h2{font-size:14px;overflow-wrap:anywhere}' +
    'div{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start}figure{margin:0;max-width:195px}' +
    'img,video{width:195px}figcaption{font-size:11px;overflow-wrap:anywhere}' +
    '.trace{max-width:none;width:100%}</style>' +
    `<h1>${escape(id)}</h1>${report}${note}${sections.join('') || '<p>No runs yet.</p>'}`
  );
}

function handler(site) {
  const prefix = `/${site.token}/`;
  return async (request, response) => {
    const [target] = request.url.split('?');
    if (!target.startsWith(prefix)) return send(response, 404, 'Not found');
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return send(response, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    if (target === prefix) {
      const host = String(request.headers.host).replace(/:\d+$/, '');
      const page = await indexPage(site, LOOPBACK.includes(host));
      return send(response, 200, page, { 'Content-Type': RUN_TYPES.html });
    }
    let segments;
    try {
      segments = target.slice(prefix.length).split('/').map(decodeURIComponent);
    } catch {
      return send(response, 404, 'Not found');
    }
    const found =
      segments[0] === 'viewer'
        ? await findFile(site.viewer, segments.slice(1), VIEWER_TYPES)
        : await findFile(site.dir, segments, RUN_TYPES);
    return found ? sendFile(request, response, found) : send(response, 404, 'Not found');
  };
}

/** Listens on the network, or on 127.0.0.1 with `local`; resolves to the server once it does. */
export async function startReport({ dir, id, local, port }, { out, interfaces }) {
  const isDirectory = await stat(dir).then(
    (info) => info.isDirectory(),
    () => false
  );
  if (!isDirectory) throw new ReportError('nothing to view: .verify/' + id + ' does not exist');
  const token = randomBytes(16).toString('hex');
  const handle = handler({ dir, id, token, viewer: viewerDir() });
  const server = createServer((request, response) => {
    handle(request, response).catch(() => response.destroy());
  });
  await new Promise((resolve, reject) => {
    const failed = (error) =>
      reject(
        new ReportError(
          error.code === 'EADDRINUSE' ? `port ${port} is in use` : 'could not start the server'
        )
      );
    server.once('error', failed);
    server.listen(port, local ? '127.0.0.1' : '0.0.0.0', () => {
      server.off('error', failed);
      resolve();
    });
  });
  server.on('error', (error) => out.write(`[verify-report] server error: ${error.code}\n`));
  const address = (host) => `http://${host}:${server.address().port}/${token}/`;
  const network = local
    ? []
    : Object.values(interfaces())
        .flat()
        .filter((entry) => entry.family === 'IPv4' && !entry.internal)
        .map((entry) => address(entry.address));
  out.write(
    [
      `Runs of ${id}:`,
      '  This machine: ' + address('127.0.0.1'),
      ...network.map((link) => '  Network:      ' + link),
      ...(local
        ? []
        : [
            'Warning: traces hold the test password and sessions; anyone on this network with the URL, or watching its traffic, can read them (--local: this machine only).',
            'The trace viewer works on the 127.0.0.1 URL; network URLs offer the trace download.'
          ]),
      `Stop: Ctrl+C or kill ${process.pid}`,
      ''
    ].join('\n')
  );
  return server;
}
