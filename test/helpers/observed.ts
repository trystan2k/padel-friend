import { vi } from 'vitest';
import { observeOperation, runWithDiagnostics } from '../../src/lib/diagnostics.server';

/** Runs a read as a server function would and returns its answer with the lines it logged. */
export async function observed<T>(task: () => Promise<T>) {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    const value = await runWithDiagnostics({ kind: 'request', id: 'req-1' }, () =>
      observeOperation('testOperation', task)
    );
    const lines = spy.mock.calls.map(([line]): unknown => JSON.parse(String(line)));
    return { value, lines };
  } finally {
    spy.mockRestore();
  }
}
