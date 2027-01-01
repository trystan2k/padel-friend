import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseAst } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// PAF-175 Class 2: a build run with a non-production NODE_ENV once baked DevStyleXInject's dev
// branch into the artifact (SSR <link href="/virtual:stylex.css"> + a client import of
// 'virtual:stylex:runtime'). Those virtual modules only exist behind the dev server, so the preview
// answered 404 and the browser logged "Failed to load resource". This contract inspects the REAL
// emitted client and SSR output. Like the bundle cascade gate in styles.cascade.test.ts, a missing
// Build Output means a standalone unit run before any build and skips; once it exists, every missing
// piece fails loudly. `pnpm complete-check` builds first, so the gate always executes there.
//
// The triggering condition is an AMBIENT non-production NODE_ENV, which a normal prod-env build never
// reproduces: a prod build passes even with the vite.config.ts guard removed. The hostile-env lane at
// the bottom therefore builds the app itself under NODE_ENV=development from a throwaway project root (the
// E2E-consumed .cloudflare/output is never touched) and runs the SAME artifact checks on that output. It also asserts
// the service-worker registration survived, because Vite derives import.meta.env.PROD from the same
// NODE_ENV and a dev-env build would otherwise fold the production-gated registration away.
const ROOT = path.resolve(import.meta.dirname, '..');
// Build Output v1: client assets and the server bundle of a build of this checkout.
const OUTPUT = path.resolve(import.meta.dirname, '../.cloudflare/output/v1');
const EXECUTABLE = /\.(?:m?js|html)$/;
const DEV_STYLE_REFERENCE = /virtual:stylex|virtual_stylex|\/virtual:stylex\.css/;
// The SSR manifest is the server code that lists the stylesheets, in whichever file it was bundled.
const STYLESHEET_MANIFEST = /\bcss:\s*\[/;
// StyleX atomic rule: a hashed class whose body reads a design token.
const STYLEX_ATOMIC_RULE = /\.x[a-z0-9]{3,}\s*\{[^}]*var\(--/;
const STYLEX_PRIORITY_LAYER = /@layer priority1\b/;
// Service-worker registration (src/features/pwa): the update controller's default script URL, its
// root-scope register call and the browser container binding. Pattern-matched on shape, not on
// minifier-chosen identifiers. The `'serviceWorker' in navigator` capability probe is NOT a marker:
// the push code carries it too, so it survives even when registration is folded away.
const SW_SCRIPT = /\/sw\.js/;
const SW_REGISTER_CALL = /\.register\(\s*[\w$]+\s*,\s*\{\s*scope:\s*[`'"]\/[`'"]\s*\}\s*\)/;
const SW_CONTAINER = /container:\s*navigator\.serviceWorker/;
// A `PROD=false` build folds the registration guard into an unconditional early return.
const SW_FOLDED_GUARD = /!1\s*\|\|\s*!\s*\(\s*[`'"]serviceWorker[`'"]\s*in\s+navigator/;

interface EmittedFile {
  file: string;
  content: string;
}

function findDevStyleReferences(files: EmittedFile[]): string[] {
  return files
    .filter(({ file, content }) => EXECUTABLE.test(file) && DEV_STYLE_REFERENCE.test(content))
    .map(({ file }) => file);
}

// PAF-425: in workerd a runtime `import()` belongs to the request that started it. When that request
// is aborted the promise never settles, and whoever cached it fails every later request.
/** Parsed, not searched: bundled error messages and comments mention `import()` too. */
function hasDynamicImport(source: string): boolean {
  const pending: unknown[] = [parseAst(source)];
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node || typeof node !== 'object') continue;
    if ('type' in node && node.type === 'ImportExpression') return true;
    for (const child of Object.values(node)) pending.push(child);
  }
  return false;
}

function findDynamicImports(files: EmittedFile[]): string[] {
  return files
    .filter(
      ({ file, content }) =>
        file.startsWith(`server${path.sep}`) && /\.m?js$/.test(file) && hasDynamicImport(content)
    )
    .map(({ file }) => file);
}

function extractStylesheetHrefs(manifestSource: string): string[] {
  return [...manifestSource.matchAll(/css:\s*\[([^\]]*)\]/g)].flatMap(([, list]) =>
    [...(list ?? '').matchAll(/"([^"]+\.css)"/g)].map((match) => match[1] ?? '')
  );
}

function checkStylesheets(
  manifestSource: string,
  readClientAsset: (href: string) => string | undefined
): string[] {
  const hrefs = extractStylesheetHrefs(manifestSource);
  if (hrefs.length === 0) return ['SSR manifest references no stylesheet'];
  const problems: string[] = [];
  for (const href of new Set(hrefs)) {
    if (!/^\/assets\/[\w.-]+-[\w-]{8}\.css$/.test(href)) {
      problems.push(`${href} is not a hashed /assets stylesheet`);
      continue;
    }
    const css = readClientAsset(href);
    if (css === undefined) problems.push(`${href} is referenced by SSR but not emitted`);
    else if (!STYLEX_PRIORITY_LAYER.test(css) || !STYLEX_ATOMIC_RULE.test(css))
      problems.push(`${href} carries no StyleX computed styles`);
  }
  return problems;
}

function checkPwaRegistration(clientScripts: EmittedFile[]): string[] {
  const source = clientScripts.map(({ content }) => content).join('\n');
  const problems: string[] = [];
  if (SW_FOLDED_GUARD.test(source))
    problems.push(
      'service-worker registration guard is folded out (import.meta.env.PROD is false)'
    );
  if (!SW_SCRIPT.test(source)) problems.push('client code never references /sw.js');
  if (!SW_REGISTER_CALL.test(source))
    problems.push('client code has no root-scope service-worker register call');
  if (!SW_CONTAINER.test(source))
    problems.push('client code never binds navigator.serviceWorker to the update controller');
  return problems;
}

interface EmittedOutput {
  /** Executable files (.js/.mjs/.html) under client assets and the server bundle, relative to the Build Output root; client files start with `client/`, server files with `server/`. */
  files: EmittedFile[];
  /** SSR stylesheet manifest chunk sources found in the server output. */
  manifests: string[];
  readClientAsset: (href: string) => string | undefined;
}

/** The one artifact contract: dev-only StyleX, stylesheets, no server `import()`, PWA registration. */
function checkArtifact({ files, manifests, readClientAsset }: EmittedOutput): string[] {
  const problems: string[] = [];
  if (files.length === 0) problems.push('no emitted executable files');
  problems.push(
    ...findDevStyleReferences(files).map((file) => `${file} references the dev-only StyleX module`)
  );
  problems.push(...findDynamicImports(files).map((file) => `${file} has a runtime import()`));
  if (manifests.length !== 1) problems.push('SSR stylesheet manifest chunk is missing');
  else problems.push(...checkStylesheets(manifests[0] ?? '', readClientAsset));
  problems.push(
    ...checkPwaRegistration(
      files.filter(({ file }) => file.startsWith(`client${path.sep}`) && /\.m?js$/.test(file))
    )
  );
  return problems;
}

function readOutput(outDir: string): EmittedOutput {
  const client = path.join(outDir, 'workers/default/assets');
  const server = path.join(outDir, 'workers/default/bundle');
  expect(existsSync(client), `${client} is missing`).toBe(true);
  expect(existsSync(server), `${server} is missing`).toBe(true);
  const files = [
    ...walk(client).map((file) => ({
      file: path.join('client', path.relative(client, file)),
      source: file
    })),
    ...walk(server).map((file) => ({
      file: path.join('server', path.relative(server, file)),
      source: file
    }))
  ]
    .filter(({ source }) => EXECUTABLE.test(source))
    .map(({ file, source }) => ({ file, content: readFileSync(source, 'utf8') }));
  return {
    files,
    manifests: files
      .filter(
        ({ file, content }) =>
          file.startsWith(`server${path.sep}`) && STYLESHEET_MANIFEST.test(content)
      )
      .map(({ content }) => content),
    readClientAsset: (href) => {
      const file = path.join(client, href);
      return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    }
  };
}

function walk(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? walk(path.join(directory, entry.name))
      : [path.join(directory, entry.name)]
  );
}

describe('dev-only StyleX artifact contract', () => {
  const goodManifest = 'css: ["/assets/index-Yi0DRkAY.css"],';
  const goodCss =
    '@layer priority1,priority2;@layer priority1{.xguxcyr{accent-color:var(--color-green)}}';

  it('rejects a representative SSR dev stylesheet link', () => {
    const files = [
      { file: 'server/assets/router-1.js', content: 'href:"/virtual:stylex.css"' },
      { file: 'server/assets/ok.js', content: 'href:"/assets/index-Yi0DRkAY.css"' }
    ];
    expect(findDevStyleReferences(files)).toEqual(['server/assets/router-1.js']);
  });

  it('rejects a client runtime import of the dev virtual module', () => {
    const files = [
      {
        file: 'client/assets/index-1.js',
        content: 'import("./virtual_stylex_runtime-Bb.js")'
      },
      { file: 'client/assets/index-2.js', content: 'import("virtual:stylex:runtime")' }
    ];
    expect(findDevStyleReferences(files)).toEqual([
      'client/assets/index-1.js',
      'client/assets/index-2.js'
    ]);
  });

  it('ignores sourcemaps and other non-executable source text', () => {
    const files = [
      { file: 'server/index.js.map', content: '"virtual:stylex:runtime"' },
      { file: 'client/notes.txt', content: '/virtual:stylex.css' }
    ];
    expect(findDevStyleReferences(files)).toEqual([]);
  });

  it('accepts a manifest whose stylesheet is emitted with StyleX styles', () => {
    expect(extractStylesheetHrefs(goodManifest)).toEqual(['/assets/index-Yi0DRkAY.css']);
    expect(checkStylesheets(goodManifest, () => goodCss)).toEqual([]);
  });

  it('rejects a missing stylesheet, an empty one, an unhashed one and a manifest without CSS', () => {
    expect(checkStylesheets(goodManifest, () => undefined)).toEqual([
      '/assets/index-Yi0DRkAY.css is referenced by SSR but not emitted'
    ]);
    expect(checkStylesheets(goodManifest, () => '@font-face{font-family:Inter}')).toEqual([
      '/assets/index-Yi0DRkAY.css carries no StyleX computed styles'
    ]);
    expect(checkStylesheets('css: ["/virtual:stylex.css"],', () => goodCss)).toEqual([
      '/virtual:stylex.css is not a hashed /assets stylesheet'
    ]);
    expect(checkStylesheets('css: [],', () => goodCss)).toEqual([
      'SSR manifest references no stylesheet'
    ]);
    expect(goodManifest).toMatch(STYLESHEET_MANIFEST);
  });

  it('rejects a runtime import() in server code only', () => {
    const files = [
      { file: path.join('server', 'index.js'), content: 'x = () => import("./login.js")' },
      {
        file: path.join('server', 'ok.js'),
        content: 'import { a } from "./a.js"; a(import.meta, "import(1)") // import(2)'
      },
      { file: path.join('client', 'index.js'), content: 'import("./login.js")' }
    ];
    expect(findDynamicImports(files)).toEqual([path.join('server', 'index.js')]);
  });

  describe('PWA registration marker', () => {
    const registered =
      'if(!(`serviceWorker`in navigator))return()=>void 0;let n=wi({container:navigator.serviceWorker,scriptUrl:i=`/sw.js`});' +
      'async start(){let t=await e.register(i,{scope:`/`})}';
    const client = (content: string) => [{ file: 'client/assets/index-1.js', content }];

    it('accepts the production registration shape', () => {
      expect(checkPwaRegistration(client(registered))).toEqual([]);
    });

    it('rejects a client whose registration guard was folded out by PROD=false', () => {
      const folded =
        'if(!1||!(`serviceWorker`in navigator))return()=>void 0;return{start(){}}' +
        'const probe=`serviceWorker`in navigator;';
      expect(checkPwaRegistration(client(folded))).toEqual([
        'service-worker registration guard is folded out (import.meta.env.PROD is false)',
        'client code never references /sw.js',
        'client code has no root-scope service-worker register call',
        'client code never binds navigator.serviceWorker to the update controller'
      ]);
    });

    it('rejects a client with only the capability probe and an unrelated register call', () => {
      const incidental = 'const ok=`serviceWorker`in navigator;api.register({subscription:n})';
      expect(checkPwaRegistration(client(incidental))).toEqual([
        'client code never references /sw.js',
        'client code has no root-scope service-worker register call',
        'client code never binds navigator.serviceWorker to the update controller'
      ]);
    });

    it('fails the whole artifact contract when styles are fine but registration is missing', () => {
      const output = (content: string): EmittedOutput => ({
        files: [{ file: path.join('client', 'assets', 'index-1.js'), content }],
        manifests: [goodManifest],
        readClientAsset: () => goodCss
      });
      expect(checkArtifact(output(registered))).toEqual([]);
      expect(
        checkArtifact(output('if(!1||!(`serviceWorker`in navigator))return()=>void 0;'))
      ).toEqual([
        'service-worker registration guard is folded out (import.meta.env.PROD is false)',
        'client code never references /sw.js',
        'client code has no root-scope service-worker register call',
        'client code never binds navigator.serviceWorker to the update controller'
      ]);
    });
  });

  describe.skipIf(!existsSync(OUTPUT))('fresh build output', () => {
    it('emits no dev-only StyleX reference in client or SSR code', () => {
      const { files } = readOutput(OUTPUT);
      expect(files.length).toBeGreaterThan(0);
      expect(findDevStyleReferences(files)).toEqual([]);
    });

    it('serves the SSR-referenced stylesheets as emitted hashed assets with StyleX styles', () => {
      const { manifests, readClientAsset } = readOutput(OUTPUT);
      expect(manifests, 'SSR stylesheet manifest chunk is missing').toHaveLength(1);
      expect(checkStylesheets(manifests[0] ?? '', readClientAsset)).toEqual([]);
    });

    it('loads nothing through a runtime import() on the server', () => {
      const { files } = readOutput(OUTPUT);
      expect(files.map(({ file }) => file)).toContain(path.join('server', 'index.js'));
      expect(findDynamicImports(files)).toEqual([]);
    });

    it('keeps the service-worker registration in the client code', () => {
      expect(checkArtifact(readOutput(OUTPUT))).toEqual([]);
    });
  });

  // Hostile-env lane: a REAL build under the ambient NODE_ENV that used to bake dev-only code into the
  // artifact. The Cloudflare plugin 2.x writes Build Output only to `<project root>/.cloudflare/output/v1`
  // (the output directory cannot be redirected), so the build runs from a throwaway project root whose
  // sources are symlinks to this checkout. The shared Build Output that E2E consumes is never touched,
  // and there is nothing to restore.
  describe('build under ambient NODE_ENV=development', () => {
    const VITE_BIN = path.join(ROOT, 'node_modules/vite/bin/vite.js');
    const LINKED = [
      'src',
      'public',
      'design-tokens',
      'node_modules',
      'vite.config.ts',
      'cloudflare.config.ts',
      'tsconfig.json',
      'package.json'
    ];
    let buildRoot = '';
    let output: EmittedOutput | undefined;

    beforeAll(() => {
      buildRoot = mkdtempSync(path.join(tmpdir(), 'pf-hostile-build-'));
      for (const name of LINKED) symlinkSync(path.join(ROOT, name), path.join(buildRoot, name));
      // Production mode: no E2E selection or VITEST markers from the surrounding run.
      const env = Object.fromEntries(
        Object.entries(process.env).filter(
          ([key]) => !key.startsWith('VITEST') && key !== 'E2E_BUILD'
        )
      );
      execFileSync(process.execPath, [VITE_BIN, 'build'], {
        cwd: buildRoot,
        env: { ...env, NODE_ENV: 'development' },
        stdio: 'pipe',
        timeout: 240_000
      });
      output = readOutput(path.join(buildRoot, '.cloudflare/output/v1'));
    }, 300_000);

    afterAll(() => {
      if (buildRoot) rmSync(buildRoot, { recursive: true, force: true });
    });

    it('passes the same artifact contract, with no runtime import() on the server', () => {
      if (!output) throw new Error('hostile build produced no output');
      expect(checkArtifact(output)).toEqual([]);
    });
  });
});
