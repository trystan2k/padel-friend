const POLL_MS = 50;
const TIMEOUT_MS = 5_000;

/**
 * PostgreSQL removes a closed backend from pg_stat_activity a moment after the client socket
 * closes, so re-read until the count matches; a real leak still fails after the timeout.
 */
export async function waitForBaseline(
  readCount: () => Promise<number>,
  baseline: number
): Promise<void> {
  const deadline = Date.now() + TIMEOUT_MS;
  let count = await readCount();
  while (count !== baseline && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    count = await readCount();
  }
  if (count !== baseline)
    throw new Error(
      `Trusted SQL transport backend count ${count} did not return to baseline ${baseline}`
    );
}
