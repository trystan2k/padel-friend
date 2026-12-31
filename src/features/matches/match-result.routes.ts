import { getMyPlayerProfile } from '../player/player.functions';
import { getResultAdminCapability } from '../result-repairs/repair.functions';
import { getMatchEventResultProposals } from './match-result.functions';
import type { ResultCorrectionsData } from './MatchResultCorrections';
import { getResultAmendments, getResultDisputeResolutions } from './result-amendment.functions';

/** Best-effort private proposal read consumed by the match route adapter. */
export async function loadMatchResultProposals(eventId: string) {
  try {
    const result = await getMatchEventResultProposals({ data: { event_id: eventId } });
    return {
      proposals: result.status === 'ok' ? result.value : [],
      proposalsError: result.status === 'error' ? result.code !== 'forbidden' : false,
      proposalsForbidden: result.status === 'error' && result.code === 'forbidden'
    };
  } catch {
    return { proposals: [], proposalsError: true, proposalsForbidden: false };
  }
}

/**
 * Best-effort correction read for the match route adapter. A failed read degrades to a visible
 * unavailable note; the admin flag only gates display, since each command is authorized by SQL.
 */
export async function loadResultCorrections(
  eventId: string,
  /** A promise when the event is still being read: only the admin capability waits for it. */
  communityId: string | null | Promise<string | null>
): Promise<ResultCorrectionsData> {
  const [amendments, resolutions, isAdmin, caller] = await Promise.all([
    getResultAmendments({ data: { event_id: eventId } }).catch(() => null),
    getResultDisputeResolutions({ data: { event_id: eventId } }).catch(() => null),
    Promise.resolve(communityId).then((id) =>
      id ? getResultAdminCapability({ data: { community_id: id } }).catch(() => false) : false
    ),
    getMyPlayerProfile().catch(() => null)
  ]);
  // Unreadable corrections look like none for callers without access to them.
  const failed = [amendments, resolutions].some(
    (read) =>
      read?.status !== 'ok' &&
      !(read?.status === 'error' && (read.code === 'forbidden' || read.code === 'not_found'))
  );
  return {
    amendments: amendments?.status === 'ok' ? amendments.value : [],
    resolutions: resolutions?.status === 'ok' ? resolutions.value : [],
    amendmentsError: failed,
    isAdmin,
    callerId: caller?.user_id ?? null
  };
}
