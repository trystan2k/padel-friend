import type { JoinPlacement } from '../../src/features/matches/match-join-bar';
import type { CommunityJoin } from '../../src/features/matches/MatchCommunityJoin';

/** The page's inputs to the registration panel: by default, a place in a filling group. */
export function panelProps(placement: Partial<JoinPlacement> = {}) {
  const community: CommunityJoin = {
    state: { kind: 'members_only' },
    pending: false,
    feedback: null,
    joinedName: null,
    join: () => undefined
  };
  return {
    placement: {
      forecast: { kind: 'group', group: 2 },
      completes: false,
      fittingLevel: 3.82,
      levelFits: true,
      formable: true,
      ownApproval: false,
      ...placement
    } satisfies JoinPlacement,
    community,
    onRetry: () => undefined
  };
}
