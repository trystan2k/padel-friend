import type { Server } from 'node:http';

export class ReportError extends Error {}

export type Interfaces = () => Record<
  string,
  Array<{ family: string; internal: boolean; address: string }> | undefined
>;

export function startReport(
  options: { dir: string; id: string; local: boolean; port: number },
  io: { out: { write(text: string): unknown }; interfaces: Interfaces }
): Promise<Server>;
