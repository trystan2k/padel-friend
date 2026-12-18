export type StackId = 'a' | 'b';

export interface StackIndexEntry {
  id: StackId;
  label: string;
  projectId: string;
  workdir: string;
  portBase: number;
  profile: string | undefined;
  generated: boolean;
}

export interface StackIdentity {
  id: StackId;
  label: string;
  projectId: string;
  workdir: string;
  generated: boolean;
  profile: string | undefined;
  apiUrl: string;
  ports: Record<
    | 'shadow'
    | 'api'
    | 'db'
    | 'studio'
    | 'mail'
    | 'analytics'
    | 'pooler'
    | 'inspector'
    | 'controlledOAuth',
    number
  >;
  controlledOAuthPort: number;
  dbContainer: string;
  config: Record<string, string | number | boolean>;
}

export const TEST_STACKS: Record<StackId, StackIndexEntry>;
export const STACK_IDS: StackId[];
export const PORT_OFFSETS: Record<string, number>;
export const PUBLIC_BUILD_STACK: StackId;

export const RENDERED_KEYS: Record<
  string,
  (raw: string, target: StackIdentity, base: StackIdentity) => string
>;
export function renderStackConfig(baseText: string, id: string): string;
export function ensureStackWorkdir(id: string, options?: { root?: string }): StackIdentity;

export function stackIdentity(id: string): StackIdentity;
export function activeTestStack(env?: Record<string, string | undefined>): StackIdentity;
export function stackForPorts(ports: {
  api: string | number;
  db: string | number;
  mail: string | number;
}): StackIdentity | undefined;
