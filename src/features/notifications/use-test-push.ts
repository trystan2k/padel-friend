import { useRef, useState } from 'react';
import { sendMyTestPush } from './push.functions';
import type { TestPushResult } from './push-test.server';

type TestController = {
  currentEndpoint(): Promise<string | null>;
  expireDevice(): Promise<void>;
};

/** One test push at a time to this device. An expired device is dropped so setup can start over. */
export function useTestPush(controller: TestController) {
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<TestPushResult | null>(null);
  const running = useRef(false);

  async function send() {
    if (running.current) return null;
    running.current = true;
    setSending(true);
    setResult(null);
    let next: TestPushResult = 'failed';
    try {
      const endpoint = await controller.currentEndpoint();
      next = endpoint ? (await sendMyTestPush({ data: { endpoint } })).result : 'expired';
      if (next === 'expired') await controller.expireDevice();
    } catch {
      // Network or session failure: the generic message applies.
    } finally {
      running.current = false;
      setSending(false);
    }
    setResult(next);
    return next;
  }

  return { sending, result, send, clear: () => setResult(null) };
}
