export const GATE_STACK_ENV: string[];
export const RESET_A_COMMAND: string;
export const RESET_ALL_COMMAND: string;

export interface IntegrationGatePlan {
  mode: 'two' | 'single';
  stacks: string[];
  resetCommand: string;
  integrationEnv: Record<string, string>;
  notice: string;
  summary: string;
}

export function stripGateStackEnv(
  env: Record<string, string | undefined>
): Record<string, string | undefined>;
export function integrationPlan(input: {
  probe: () => { available: boolean; reason: string };
}): IntegrationGatePlan;
export function lockGateStacks<L>(input: {
  plan: IntegrationGatePlan | undefined;
  acquire: (stacks: string[]) => L;
}): { plan: IntegrationGatePlan | undefined; locks: L };
export function stageStackEnv(
  stageName: string,
  plan: IntegrationGatePlan | undefined
): Record<string, string>;
