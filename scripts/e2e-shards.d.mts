export const VISUAL_GREP: string;
export const SERIAL_SPECS: string[];
export function listSpecs(dir?: string): string[];
export function gateLanes(dir?: string): { main: string[]; serial: string[] };
export function repoRelativeSpec(dir: string, spec: string): string;
export function laneArgs(lane: string, specs?: string[]): string[];
