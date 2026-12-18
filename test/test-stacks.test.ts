import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PORT_OFFSETS,
  PUBLIC_BUILD_STACK,
  RENDERED_KEYS,
  STACK_IDS,
  TEST_STACKS,
  activeTestStack,
  ensureStackWorkdir,
  renderStackConfig,
  stackForPorts,
  stackIdentity
} from '../scripts/test-stacks.mjs';
import {
  TEST_API_URL,
  TEST_CONFIG,
  TEST_PROJECT_ID,
  TEST_WORKDIR,
  assertTestConfig,
  parseSimpleToml
} from '../scripts/test-stack.mjs';
import { TEST_DB_CONTAINER } from '../scripts/test-stack-env.mjs';

const repoDir = process.cwd();

describe('indexed test stack identities', () => {
  it('derives stack A exactly as the historical literals', () => {
    const a = stackIdentity('a');
    expect(a.projectId).toBe('padel-friend-test');
    expect(a.workdir).toBe(path.join(repoDir, 'test/stack'));
    expect(a.apiUrl).toBe('http://127.0.0.1:55421');
    expect(a.dbContainer).toBe('supabase_db_padel-friend-test');
    expect(a.controlledOAuthPort).toBe(55499);
    expect(a.ports).toEqual({
      shadow: 55420,
      api: 55421,
      db: 55422,
      studio: 55423,
      mail: 55424,
      analytics: 55427,
      pooler: 55429,
      inspector: 55483,
      controlledOAuth: 55499
    });
    expect(a.config).toEqual({
      project_id: 'padel-friend-test',
      'api.port': 55421,
      'db.port': 55422,
      'db.shadow_port': 55420,
      'db.pooler.enabled': false,
      'db.pooler.port': 55429,
      'studio.port': 55423,
      'local_smtp.port': 55424,
      'analytics.port': 55427,
      'edge_runtime.inspector_port': 55483
    });
    expect(a.profile).toBeUndefined();
    expect(a.generated).toBe(false);
  });

  it('keeps the stack-A aliases the CI, E2E and release callers use', () => {
    expect(TEST_WORKDIR).toBe(stackIdentity('a').workdir);
    expect(TEST_PROJECT_ID).toBe('padel-friend-test');
    expect(TEST_API_URL).toBe('http://127.0.0.1:55421');
    expect(TEST_CONFIG).toEqual(stackIdentity('a').config);
    expect(TEST_DB_CONTAINER).toBe('supabase_db_padel-friend-test');
  });

  it('derives stack B as the spike table: lean profile, generated workdir', () => {
    const b = stackIdentity('b');
    expect(b.projectId).toBe('padel-friend-test-b');
    expect(b.workdir).toBe(path.join(repoDir, 'test/stack-b'));
    expect(b.apiUrl).toBe('http://127.0.0.1:55521');
    expect(b.dbContainer).toBe('supabase_db_padel-friend-test-b');
    expect(b.ports).toEqual({
      shadow: 55520,
      api: 55521,
      db: 55522,
      studio: 55523,
      mail: 55524,
      analytics: 55527,
      pooler: 55529,
      inspector: 55583,
      controlledOAuth: 55599
    });
    expect(b.profile).toBe('ci-lean');
    expect(b.generated).toBe(true);
  });

  it('never overlaps a port between stack A, stack B and the dev stack', () => {
    const dev = [55320, 55321, 55322, 55323, 55324, 55327, 55329, 55399];
    const all = [...dev, ...STACK_IDS.flatMap((id) => Object.values(stackIdentity(id).ports))];
    expect(new Set(all).size).toBe(all.length);
    expect(Object.keys(PORT_OFFSETS)).toContain('controlledOAuth');
    for (const id of STACK_IDS) expect(TEST_STACKS[id].id).toBe(id);
  });

  it('keeps the public-build descriptor on stack A', () => {
    expect(PUBLIC_BUILD_STACK).toBe('a');
    const build = JSON.parse(readFileSync('test/stack/public-build.json', 'utf8'));
    expect(build.supabaseUrl).toBe(stackIdentity(PUBLIC_BUILD_STACK).apiUrl);
  });

  it('matches the tracked stack-A config and the controlled OAuth wiring', () => {
    const config = readFileSync('test/stack/supabase/config.toml', 'utf8');
    const a = stackIdentity('a');
    expect(config).toContain(
      'host.docker.internal:' + a.controlledOAuthPort + '/realms/controlled'
    );
    expect(config).toContain(a.apiUrl + '/auth/v1/callback');
  });

  it('selects the active stack through TEST_STACK only: unset = a, a|b, anything else throws', () => {
    expect(activeTestStack({}).id).toBe('a');
    expect(activeTestStack({ TEST_STACK: 'a' }).id).toBe('a');
    expect(activeTestStack({ TEST_STACK: 'b' }).id).toBe('b');
    for (const bad of ['', 'c', 'B', 'dev', '55421', '../x'])
      expect(() => activeTestStack({ TEST_STACK: bad })).toThrow(/TEST_STACK must be one of/);
    expect(() => stackIdentity('dev')).toThrow(/Unknown test stack/);
  });

  it('finds the one stack whose API, database and Mailpit ports all match', () => {
    expect(stackForPorts({ api: 55421, db: 55422, mail: 55424 })?.id).toBe('a');
    expect(stackForPorts({ api: '55521', db: '55522', mail: '55524' })?.id).toBe('b');
    expect(stackForPorts({ api: 55421, db: 55522, mail: 55424 })).toBeUndefined();
    expect(stackForPorts({ api: 55321, db: 55322, mail: 55324 })).toBeUndefined();
  });
});

describe('generated stack B workdir', () => {
  const baseText = readFileSync('test/stack/supabase/config.toml', 'utf8');
  const base = parseSimpleToml(baseText);
  const rendered = () => parseSimpleToml(renderStackConfig(baseText, 'b'));

  it('changes only the identity keys of the stack A config', () => {
    const b = rendered();
    const changed = Object.keys({ ...base, ...b }).filter(
      (key) => JSON.stringify(base[key]) !== JSON.stringify(b[key])
    );
    expect(changed.sort()).toEqual(Object.keys(RENDERED_KEYS).sort());
    // Everything else, the redirect allow-list included, is byte-for-byte A's.
    expect(b['auth.additional_redirect_urls']).toEqual(base['auth.additional_redirect_urls']);
    expect(b['auth.external.keycloak.url']).toBe(
      'http://host.docker.internal:55599/realms/controlled'
    );
    expect(b['auth.external.keycloak.redirect_uri']).toBe(
      'http://127.0.0.1:55521/auth/v1/callback'
    );
  });

  it('passes stack B contract and not stack A contract; A passes its own', () => {
    expect(() => assertTestConfig(rendered(), 'b')).not.toThrow();
    expect(() => assertTestConfig(rendered(), 'a')).toThrow(/drifted/);
    expect(() => assertTestConfig(base, 'a')).not.toThrow();
  });

  it('covers every port key of the tracked config (a new port key must be rendered)', () => {
    const portKeys = Object.keys(base).filter((key) => /(^|[._])port$|_port$/.test(key));
    expect(portKeys.filter((key) => !Object.hasOwn(RENDERED_KEYS, key))).toEqual([]);
  });

  it('is marked generated and renders deterministically', () => {
    const text = renderStackConfig(baseText, 'b');
    expect(text.startsWith('# GENERATED')).toBe(true);
    expect(renderStackConfig(baseText, 'b')).toBe(text);
  });

  it('fails closed when an identity key is missing or duplicated', () => {
    expect(() => renderStackConfig(baseText.replace(/^project_id = .*$/m, ''), 'b')).toThrow(
      /project_id/
    );
    expect(() => renderStackConfig(baseText + '\n[studio]\nport = 1\n', 'b')).toThrow(
      /studio\.port/
    );
    expect(() => renderStackConfig(baseText.replace(':55499', ':1'), 'b')).toThrow(
      /expected port 55499/
    );
  });

  describe('on disk', () => {
    let root: string;
    beforeEach(() => {
      root = mkdtempSync(path.join(tmpdir(), 'stack-b-'));
      mkdirSync(path.join(root, 'test/stack'), { recursive: true });
      cpSync('test/stack/supabase', path.join(root, 'test/stack/supabase'), {
        recursive: true,
        verbatimSymlinks: true
      });
      mkdirSync(path.join(root, 'supabase/migrations'), { recursive: true });
      writeFileSync(path.join(root, 'supabase/seed.sql'), '-- seed\n');
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('writes the config, links migrations/seed to the canonical files and copies templates', () => {
      const identity = ensureStackWorkdir('b', { root });
      expect(identity.id).toBe('b');
      const dir = path.join(root, 'test/stack-b/supabase');
      expect(readFileSync(path.join(dir, 'config.toml'), 'utf8')).toBe(
        renderStackConfig(baseText, 'b')
      );
      for (const [name, canonical] of [
        ['migrations', 'supabase/migrations'],
        ['seed.sql', 'supabase/seed.sql']
      ] as const) {
        expect(readlinkSync(path.join(dir, name))).toBe('../../../' + canonical);
        expect(realpathSync(path.join(dir, name))).toBe(realpathSync(path.join(root, canonical)));
      }
      expect(readFileSync(path.join(dir, 'templates/invite.html'))).toEqual(
        readFileSync('test/stack/supabase/templates/invite.html')
      );
    });

    it('is idempotent and repairs drift, rewriting only what changed', () => {
      ensureStackWorkdir('b', { root });
      const config = path.join(root, 'test/stack-b/supabase/config.toml');
      const before = statSync(config).mtimeMs;
      ensureStackWorkdir('b', { root });
      expect(statSync(config).mtimeMs).toBe(before);
      writeFileSync(config, 'project_id = "padel-friend"\n');
      rmSync(path.join(root, 'test/stack-b/supabase/seed.sql'));
      ensureStackWorkdir('b', { root });
      expect(readFileSync(config, 'utf8')).toBe(renderStackConfig(baseText, 'b'));
      expect(readlinkSync(path.join(root, 'test/stack-b/supabase/seed.sql'))).toBe(
        '../../../supabase/seed.sql'
      );
    });

    it('does nothing for the tracked stack A', () => {
      expect(ensureStackWorkdir('a', { root }).id).toBe('a');
      expect(existsSync(path.join(root, 'test/stack-b'))).toBe(false);
    });
  });
});
