import { describe, expect, it, vi } from 'vitest';
import {
  RESET_ALL_COMMAND,
  RESET_A_COMMAND,
  integrationPlan,
  lockGateStacks,
  stageStackEnv,
  stripGateStackEnv
} from '../scripts/complete-check-plan.mjs';

const available = () => ({ available: true, reason: '' });
const unavailable = (reason: string) => () => ({ available: false, reason });

describe('complete-check stack plan', () => {
  it('two-stack: resets both stacks, requires two for integration and says so', () => {
    expect(integrationPlan({ probe: available })).toEqual({
      mode: 'two',
      stacks: ['a', 'b'],
      resetCommand: 'pnpm test:stack:reset --stack=all',
      integrationEnv: { INTEGRATION_STACKS: '2' },
      notice: '[complete-check] integration: two stacks (A shard 1/2, B shard 2/2)',
      summary: 'two-stack'
    });
    expect(RESET_ALL_COMMAND).toBe('pnpm test:stack:reset --stack=all');
  });

  it('fallback: resets A only, forces single integration, notice has reason and setup hint', () => {
    const plan = integrationPlan({ probe: unavailable('stack B is not running') });
    expect(plan).toMatchObject({
      mode: 'single',
      stacks: ['a'],
      resetCommand: RESET_A_COMMAND,
      integrationEnv: { INTEGRATION_STACKS: '1' },
      summary: 'single-stack (stack B is not running)'
    });
    expect(plan.notice).toBe(
      '[complete-check] stack B unavailable (stack B is not running); integration falls back to one run on stack A. Set it up: pnpm test:stack:up --stack=b.'
    );
  });

  describe('locking the planned stacks', () => {
    const lockError = (stack: string) =>
      new Error(`Test stack ${stack} is in use by pid 9 (other run)`);

    it('takes every planned stack when free', () => {
      const plan = integrationPlan({ probe: available });
      const acquire = vi.fn<(stacks: string[]) => string>(() => 'locks');
      expect(lockGateStacks({ plan, acquire })).toEqual({ plan, locks: 'locks' });
      expect(acquire.mock.calls).toEqual([[['a', 'b']]]);
    });

    it('degrades to the single-stack plan when B was taken after the probe, naming why', () => {
      const plan = integrationPlan({ probe: available });
      const acquire = vi.fn<(stacks: string[]) => string>((stacks) => {
        if (stacks.includes('b')) throw lockError('B');
        return 'a-only';
      });
      const result = lockGateStacks({ plan, acquire });
      expect(acquire.mock.calls).toEqual([[['a', 'b']], [['a']]]);
      expect(result.locks).toBe('a-only');
      expect(result.plan).toMatchObject({
        mode: 'single',
        stacks: ['a'],
        resetCommand: RESET_A_COMMAND,
        integrationEnv: { INTEGRATION_STACKS: '1' }
      });
      expect(result.plan?.notice).toContain('stack B unavailable (Test stack B is in use by pid 9');
      expect(result.plan?.notice).toContain('pnpm test:stack:up --stack=b');
    });

    it('still aborts when stack A itself is busy', () => {
      const plan = integrationPlan({ probe: available });
      const acquire = () => {
        throw lockError('A');
      };
      expect(() => lockGateStacks({ plan, acquire })).toThrow('Test stack A is in use');
    });

    it('never degrades a single-stack or e2e-only gate', () => {
      const single = integrationPlan({ probe: unavailable('stack B is not set up') });
      const busy = () => {
        throw lockError('A');
      };
      expect(() => lockGateStacks({ plan: single, acquire: busy })).toThrow('in use');
      expect(() => lockGateStacks({ plan: undefined, acquire: busy })).toThrow('in use');
    });
  });

  it('probes exactly once', () => {
    const probe = vi.fn<() => { available: boolean; reason: string }>(available);
    integrationPlan({ probe });
    expect(probe).toHaveBeenCalledOnce();
  });

  it('strips the caller stack selection and nothing else', () => {
    expect(
      stripGateStackEnv({
        TEST_STACK: 'b',
        INTEGRATION_STACKS: '2',
        TEST_STACK_LOCK_OWNER: '1:x',
        KEEP: 'yes'
      })
    ).toEqual({ KEEP: 'yes' });
  });

  it('adds stack env per stage: integration per plan, E2E and db:types pinned to A', () => {
    const plan = integrationPlan({ probe: available });
    expect(stageStackEnv('test:integration', plan)).toEqual({ INTEGRATION_STACKS: '2' });
    for (const stage of ['db:types:check', 'db:reset:e2e', 'test:e2e'])
      expect(stageStackEnv(stage, plan)).toEqual({ TEST_STACK: 'a' });
    for (const stage of ['build', 'test:unit', 'db:reset'])
      expect(stageStackEnv(stage, plan)).toEqual({});
    expect(stageStackEnv('test:integration', undefined)).toEqual({});
  });
});
