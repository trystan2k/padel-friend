import type { IncomingMessage, Server, ServerResponse } from 'node:http';

export class ReportError extends Error {}

export type Interfaces = () => Record<
  string,
  Array<{ family: string; internal: boolean; address: string }> | undefined
>;

export function viewerDir(): string;

export function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  found: { file: string; type: string; size: number }
): void;

export function startReport(
  options: { dir: string; id: string; local: boolean; port: number },
  io: { out: { write(text: string): unknown }; interfaces: Interfaces }
): Promise<Server>;
