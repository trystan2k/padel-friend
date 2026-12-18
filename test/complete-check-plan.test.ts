import { describe, expect, it, vi } from 'vitest';
import {
  RESET_ALL_COMMAND,
  RESET_A_COMMAND,
  integrationPlan,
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
