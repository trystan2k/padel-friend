import type { Database } from '../../lib/supabase/database.types';

type Enums = Database['public']['Enums'];

/** What the player and one community are to each other right now. */
export type CommunityEntryState =
  | {
      state: 'invited';
      name: string;
      visibility: Enums['community_visibility'];
      join_policy: Enums['community_join_policy'];
      member_count: number;
      /** Null for a withdrawn or deleted account. */
      inviter_name: string | null;
      expires_at: string;
    }
  | {
      state: 'waiting';
      name: string;
      visibility: Enums['community_visibility'];
      requested_at: string;
      via_invitation: boolean;
    }
  /** The inviter is null too when the player did not come by invitation. */
  | { state: 'active'; name: string; inviter_name: string | null; via_invitation: boolean }
  | { state: 'declined'; name: string; via_invitation: boolean }
  | { state: 'unavailable' };

function unreadable(): never {
  throw new Error('UNREADABLE_RESPONSE');
}

const text = (value: unknown) => (typeof value === 'string' ? value : unreadable());
const optionalText = (value: unknown) => (value === null ? null : text(value));
const flag = (value: unknown) => (typeof value === 'boolean' ? value : unreadable());
const visibility = (value: unknown) =>
  value === 'public' || value === 'private' ? value : unreadable();

export function decodeCommunityEntry(value: unknown): CommunityEntryState {
  if (typeof value !== 'object' || value === null) unreadable();
  const row: Record<string, unknown> = Object.fromEntries(Object.entries(value));
  switch (row.state) {
    case 'invited': {
      const { join_policy, member_count } = row;
      if (join_policy !== 'instant' && join_policy !== 'admin_approval') unreadable();
      if (typeof member_count !== 'number' || !Number.isSafeInteger(member_count)) unreadable();
      return {
        state: 'invited',
        name: text(row.name),
        visibility: visibility(row.visibility),
        join_policy,
        member_count,
        inviter_name: optionalText(row.inviter_name),
        expires_at: text(row.expires_at)
      };
    }
    case 'waiting':
      return {
        state: 'waiting',
        name: text(row.name),
        visibility: visibility(row.visibility),
        requested_at: text(row.requested_at),
        via_invitation: flag(row.via_invitation)
      };
    case 'active':
      return {
        state: 'active',
        name: text(row.name),
        inviter_name: optionalText(row.inviter_name),
        via_invitation: flag(row.via_invitation)
      };
    case 'declined':
      return {
        state: 'declined',
        name: text(row.name),
        via_invitation: flag(row.via_invitation)
      };
    case 'unavailable':
      return { state: 'unavailable' };
    default:
      return unreadable();
  }
}
