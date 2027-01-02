import type { MyCommunity } from './my-communities';

/** An invitation or a request: a community the player is not in yet. */
export type WaitingCommunity = Exclude<MyCommunity, { relation: 'member' }>;

/** Invitations before requests, each by name. */
export const waitingOf = (communities: readonly MyCommunity[], locale: string) =>
  communities
    .filter((community): community is WaitingCommunity => community.relation !== 'member')
    .sort(
      (a, b) =>
        Number(b.relation === 'invited') - Number(a.relation === 'invited') ||
        a.name.localeCompare(b.name, locale)
    );
