// @vitest-environment node
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import {
  IncomingMessage,
  request,
  ServerResponse,
  type IncomingHttpHeaders,
  type Server
} from 'node:http';
import { Socket, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { main, parseReportArgs, type VerifyIO } from '../scripts/verify-feature.mjs';
import { sendFile, startReport, viewerDir } from '../scripts/verify-report.mjs';

const TRACE = 'runs/local-1/artifacts/01-a (x)/trace.zip';
const VIDEO = 'runs/local-1/artifacts/01-a (x)/video-verify.a.webm';
const LAN = {
  lo0: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
  en0: [
    { family: 'IPv6', internal: false, address: 'fe80::1' },
    { family: 'IPv4', internal: false, address: '192.168.1.20' }
  ]
};

let temp: string;
let dir: string;
const printed: string[] = [];
const servers: Server[] = [];

const put = (file: string, content = 'x') => {
  mkdirSync(path.dirname(path.join(temp, file)), { recursive: true });
  writeFileSync(path.join(temp, file), content);
};

async function start(local = true, port = 0) {
  printed.length = 0;
  const server = await startReport(
    { dir, id: 'PAF-1', local, port },
    { out: { write: (text) => void printed.push(text) }, interfaces: () => LAN }
  );
  servers.push(server);
  return server;
}

let base: { port: number; token: string };

type Reply = { status: number; headers: IncomingHttpHeaders; body: string };

/** `node:http` sends the path as written; `fetch` would normalize `..` away. */
function get(
  url: string,
  { method = 'GET', headers }: { method?: string; headers?: Record<string, string> } = {}
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port: base.port, path: url, method, headers }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => (body += chunk));
      response.on('end', () =>
        resolve({ status: response.statusCode!, headers: response.headers, body })
      );
    })
      .on('error', reject)
      .end();
  });
}
function boundTo(server: Server): AddressInfo {
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('not listening on TCP');
  return address;
}
const file = (name: string, options?: Parameters<typeof get>[1]) =>
  get('/' + base.token + '/' + name, options);

beforeAll(async () => {
  temp = mkdtempSync(path.join(tmpdir(), 'verify-report-'));
  dir = path.join(temp, 'PAF-1');
  put('PAF-1/report.html', '<h1>report</h1>');
  put('PAF-1/' + TRACE, 'zip');
  put('PAF-1/' + VIDEO, '0123456789');
  put('PAF-1/runs/local-1/artifacts/01-a (x)/screen-390-light.png');
  put('PAF-1/runs/local-1/results.json', '{}');
  put('PAF-1/.env', 'SECRET');
  put('PAF-1/.env.png', 'SECRET');
  put('PAF-1/runs/.hidden/a.png', 'SECRET');
  put('secret.png', 'SECRET');
  put('outside/a.png', 'SECRET');
  symlinkSync(path.join(temp, 'secret.png'), path.join(dir, 'link.png'));
  symlinkSync(path.join(temp, 'outside'), path.join(dir, 'linked'));
  symlinkSync(path.join(dir, '.env'), path.join(dir, 'env.html'));
  symlinkSync(path.join(dir, 'runs/local-1/results.json'), path.join(dir, 'json.png'));
  const server = await start();
  const token = /127\.0\.0\.1:\d+\/([0-9a-f]{32})\//.exec(printed.join(''))![1]!;
  base = { port: boundTo(server).port, token };
});

afterAll(() => {
  for (const server of servers) server.close();
  rmSync(temp, { recursive: true });
});

describe('verify-feature report arguments', () => {
  it('serves the network by default', () => {
    expect(parseReportArgs(['PAF-5'])).toEqual({ id: 'PAF-5', local: false, port: 0 });
    expect(parseReportArgs(['PAF-5', '--port=8080', '--local'])).toEqual({
      id: 'PAF-5',
      local: true,
      port: 8080
    });
  });

  it.each([
    [[]],
    [['../PAF-5']],
    [['PAF-5', '--lan']],
    [['PAF-5', '--port=0']],
    [['PAF-5', '--port=65536']],
    [['PAF-5', '--port=x']],
    [['PAF-5', 'extra']]
  ])('refuses %j', (argv) => {
    expect(() => parseReportArgs(argv)).toThrow('usage: pnpm verify:feature report <ID>');
  });

  it('needs no credentials, database or lock, and refuses an issue without files', async () => {
    const err: string[] = [];
    // Any other member of `io` would throw on use.
    const io: VerifyIO = Object.assign(Object.create(null), {
      err: { write: (text: string) => err.push(text) }
    });
    await expect(main(['report', 'PAF-99999'], io)).resolves.toBe(2);
    expect(err.join('')).toContain('nothing to view');
  });
});

describe('verify-feature report server', () => {
  it('binds the network by default and prints every URL with the warning', async () => {
    const server = await start(false);
    const { address, port } = boundTo(server);
    expect(address).toBe('0.0.0.0');
    const output = printed.join('');
    expect(output).toContain('http://127.0.0.1:' + port + '/');
    expect(output).toContain('http://192.168.1.20:' + port + '/');
    expect(output).not.toContain('fe80');
    expect(output.match(/^Warning: .*password and sessions.*$/gm)).toHaveLength(1);
  });

  it('binds the loopback address only with --local', async () => {
    const server = await start(true);
    expect(boundTo(server).address).toBe('127.0.0.1');
    expect(printed.join('')).not.toContain('192.168');
    expect(printed.join('')).not.toContain('Warning');
  });

  it('uses a new token on every start', async () => {
    await start();
    expect(printed.join('')).not.toContain(base.token);
  });

  it('refuses a port that is taken', async () => {
    await expect(start(true, base.port)).rejects.toThrow('port ' + base.port + ' is in use');
  });

  it.each(['/', '/report.html', '/0123456789abcdef0123456789abcdef/report.html', ''])(
    'answers 404 outside the token path: %s',
    async (url) => {
      expect((await get(url || '/' + base.token)).status).toBe(404);
      expect((await get(url || '/x', { method: 'POST' })).status).toBe(404);
    }
  );

  it.each([
    '../secret.png',
    '%2e%2e/secret.png',
    '%2e%2e%2fsecret.png',
    'runs/..%2f..%2fsecret.png',
    'viewer/../../../package.json',
    'viewer/%2e%2e/%2e%2e/index.js',
    '.env',
    '.env.png',
    'runs/.hidden/a.png',
    'link.png',
    'linked/a.png',
    'env.html',
    'json.png',
    'runs/local-1/results.json',
    'runs',
    'missing.png',
    '%zz',
    'a%00.png'
  ])('never serves %s', async (name) => {
    const reply = await file(name);
    expect(reply.status).toBe(404);
    expect(reply.body).not.toContain('SECRET');
  });

  it('allows GET and HEAD only', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS'])
      expect((await file('report.html', { method })).status).toBe(405);
    const head = await file('report.html', { method: 'HEAD' });
    expect(head).toMatchObject({ status: 200, body: '' });
    expect(head.headers['content-length']).toBe('15');
  });

  it('sends content types and keeps the token and data on this server', async () => {
    const report = await file('report.html');
    expect(report.body).toBe('<h1>report</h1>');
    expect(report.headers).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store'
    });
    expect(report.headers['content-security-policy']).toContain("default-src 'self' data: blob:");
    expect(report.headers['content-security-policy']).not.toContain('http');
    expect((await file(encodeURI(TRACE))).headers['content-type']).toBe('application/zip');
  });

  it.each([
    ['bytes=2-5', '2345', 'bytes 2-5/10'],
    ['bytes=7-', '789', 'bytes 7-9/10'],
    ['bytes=-3', '789', 'bytes 7-9/10'],
    ['bytes=0-99', '0123456789', 'bytes 0-9/10']
  ])('answers range %s', async (range, body, content) => {
    const reply = await file(encodeURI(VIDEO), { headers: { Range: range } });
    expect(reply).toMatchObject({ status: 206, body });
    expect(reply.headers).toMatchObject({
      'content-type': 'video/webm',
      'content-range': content,
      'content-length': String(body.length),
      'accept-ranges': 'bytes'
    });
  });

  it.each(['bytes=10-', 'bytes=-0'])('refuses the unsatisfiable range %s', async (range) => {
    const reply = await file(encodeURI(VIDEO), { headers: { Range: range } });
    expect(reply.status).toBe(416);
    expect(reply.headers['content-range']).toBe('bytes */10');
  });

  it.each(['bytes=5-2', 'bytes=0-1,4-5', 'lines=1-2'])(
    'ignores the range %s and sends the whole file',
    async (range) => {
      const reply = await file(encodeURI(VIDEO), { headers: { Range: range } });
      expect(reply).toMatchObject({ status: 200, body: '0123456789' });
    }
  );

  // F11: `pipeline` throws on a destroyed response without listening to the file stream.
  it('opens no file for a client that has already left', () => {
    const incoming = new IncomingMessage(new Socket());
    incoming.method = 'GET';
    const response = new ServerResponse(incoming);
    response.destroy();
    const missing = { file: path.join(dir, 'gone.png'), type: 'image/png', size: 1 };
    expect(sendFile(incoming, response, missing)).toBeUndefined();
    expect(response.headersSent).toBe(false);
  });

  it('keeps reporting server errors after it has started', async () => {
    const server = await start();
    for (const code of ['EMFILE', 'ENFILE'])
      server.emit('error', Object.assign(new Error('failed'), { code }));
    expect(printed.join('')).toContain('server error: EMFILE');
    expect(printed.join('')).toContain('server error: ENFILE');
  });

  it('indexes the report, videos, screenshots and traces', async () => {
    const { status, body } = await file('');
    expect(status).toBe(200);
    expect(body).toContain('href="report.html"');
    expect(body).toContain('src="runs/local-1/artifacts/01-a%20(x)/video-verify.a.webm"');
    expect(body).toContain('src="runs/local-1/artifacts/01-a%20(x)/screen-390-light.png"');
    expect(body).toContain('href="runs/local-1/artifacts/01-a%20(x)/trace.zip" download');
    const trace = '/' + base.token + '/runs/local-1/artifacts/01-a%20(x)/trace.zip';
    expect(body).toContain('href="viewer/index.html?trace=' + encodeURIComponent(trace) + '"');
    expect(body).not.toContain('results.json');
    expect(body).not.toContain('.hidden');
  });

  it('offers only the download on a network address, where the viewer cannot run', async () => {
    const { body } = await file('', { headers: { Host: '192.168.1.20:' + base.port } });
    expect(body).not.toContain('viewer/index.html');
    expect(body).toContain('trace.zip" download');
    expect(body).toContain('HTTPS or localhost');
  });

  it('serves every file of the installed trace viewer', async () => {
    const root = viewerDir();
    const names = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) =>
      statSync(path.join(root, name)).isFile()
    );
    expect(names).toContain('index.html');
    const refused: string[] = [];
    for (const name of names) {
      const url = 'viewer/' + name.split(path.sep).map(encodeURIComponent).join('/');
      if ((await file(url, { method: 'HEAD' })).status !== 200) refused.push(name);
    }
    expect(refused).toEqual([]);
  });

  it('serves the installed trace viewer', async () => {
    const page = await file('viewer/index.html');
    expect(page.body).toContain('Playwright Trace Viewer');
    const worker = await file('viewer/sw.bundle.js');
    expect(worker.headers['content-type']).toBe('text/javascript; charset=utf-8');
  });
});
