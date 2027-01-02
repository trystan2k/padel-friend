import { toClientError } from '../../lib/client-error.server';

const joinErrors: Record<string, string> = {
  '28000': 'UNAUTHENTICATED',
  PJ001: 'INVITATION_INVALID',
  PJ002: 'INVITATION_EXPIRED',
  PJ003: 'INVITATION_USED',
  PJ004: 'INVITATION_REVOKED',
  PJ005: 'INVITATION_NOT_FOR_USER',
  PJ006: 'ALREADY_MEMBER_OR_PENDING',
  PJ007: 'COMMUNITY_NOT_ELIGIBLE',
  PJ008: 'MEMBERSHIP_INACTIVE'
};

/** Turns the database's join and invitation errors into the client's. */
export function throwJoinError(error: { code: string }): never {
  // guard-allow: dynamic-error — value of a fixed lookup table of literal codes
  if (Object.hasOwn(joinErrors, error.code)) throw new Error(joinErrors[error.code]);
  throw toClientError(error);
}
