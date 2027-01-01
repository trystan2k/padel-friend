/** `cloudflare:workers` only exists in workerd: in Node a task handed to it just runs detached. */
export function waitUntil(_promise: Promise<unknown>): void {}
