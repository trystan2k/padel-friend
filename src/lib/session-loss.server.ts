type ErrorLike = { message?: string; code?: string; status?: number } | null;

/** An expired or invalid session invalidates the whole private view instead of one section. */
export function assertSession(error: ErrorLike): void {
  if (!error) return;
  if (error.code === 'PGRST301' || error.status === 401 || /jwt/i.test(error.message ?? ''))
    throw new Error('UNAUTHENTICATED');
}

export function isSessionLoss(error: unknown): error is Error {
  return error instanceof Error && error.message === 'UNAUTHENTICATED';
}
