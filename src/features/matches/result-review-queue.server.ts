import { toClientError } from '../../lib/client-error.server';
import { noteFailure } from '../../lib/diagnostics.server';
import { assertSession, isSessionLoss } from '../../lib/session-loss.server';
import type { PlayerClient } from '../player/player.server';
import type { MatchEventRpcListRow, ResultsToReview, ResultToReview } from './match-contracts';
import { decodeMatchRpcListRows } from './match-decoders';
import { isResultReviewCandidate } from './match-model';
import { parseResultProposals, type ResultProposal, type ResultSetRow } from './match-result-model';

/** The newest past events searched for results to review: one list call. */
const PAST_LIMIT = 50;
const PROPOSAL_BATCH = 10;
const SHOWN = 3;

type PendingReview = Pick<
  ResultProposal,
  'proposal_id' | 'sets' | 'submitted_by_name' | 'review_deadline_at'
>;
export type ResultReview = { row: MatchEventRpcListRow; proposals: PendingReview[] };
export type ResultReviewQueue = { reviews: ResultReview[]; partial: boolean };

/** Stored sets are team A first; a caller on team B reads their own games first. */
function callerSets({ sets, teams }: ResultProposal, userId: string): ResultSetRow[] {
  if (!teams.team_b.some((player) => player.user_id === userId)) return sets;
  return sets.map((set) => ({
    ...set,
    team_a_games: set.team_b_games,
    team_b_games: set.team_a_games
  }));
}

/**
 * Pending results the caller may approve or reject, shared by Home and Past. The past list only
 * counts pending groups; whether this caller may decide one is the authoritative proposal reader's
 * `can_approve` / `can_reject`. `partial` is true when a proposal read failed.
 */
export async function readResultReviewQueue(
  client: PlayerClient,
  input: { userId: string; communityId: string | null; asOf: string }
): Promise<ResultReviewQueue> {
  const { data, error } = await client.rpc('list_match_events', {
    p_entry: 'past',
    ...(input.communityId ? { p_community_id: input.communityId } : {}),
    p_cursor: '',
    p_limit: PAST_LIMIT,
    p_as_of: input.asOf
  });
  assertSession(error);
  if (error) throw new Error('MATCH_LIST_UNAVAILABLE');
  const candidates = decodeMatchRpcListRows(data).filter(isResultReviewCandidate);

  const reviews: ResultReview[] = [];
  let partial = false;
  for (let at = 0; at < candidates.length; at += PROPOSAL_BATCH) {
    const batch = await Promise.all(
      candidates.slice(at, at + PROPOSAL_BATCH).map(async (row) => {
        const reply = await client.rpc('get_match_event_result_proposals', {
          p_match_event_id: row.event_id
        });
        assertSession(reply.error);
        const proposals = reply.error ? null : parseResultProposals(reply.data);
        if (!proposals) {
          if (!reply.error) noteFailure(new Error('UNREADABLE_RESPONSE'));
          partial = true;
          return null;
        }
        const pending = proposals
          .filter(
            (proposal) =>
              proposal.status === 'pending' && (proposal.can_approve || proposal.can_reject)
          )
          .map((proposal) => ({
            proposal_id: proposal.proposal_id,
            sets: callerSets(proposal, input.userId),
            submitted_by_name: proposal.submitted_by_name,
            review_deadline_at: proposal.review_deadline_at
          }));
        return pending.length > 0 ? { row, proposals: pending } : null;
      })
    );
    reviews.push(...batch.filter((review) => review !== null));
  }
  return { reviews, partial };
}

/**
 * The Past tab's waiting results, earliest deadline first. A failed read is `unavailable`, never an
 * empty list; only an authentication failure rejects.
 */
export async function readResultsToReview(
  client: PlayerClient,
  userId: string,
  communityId: string | null
): Promise<ResultsToReview> {
  try {
    const { reviews, partial } = await readResultReviewQueue(client, {
      userId,
      communityId,
      asOf: new Date().toISOString()
    });
    const waiting: ResultToReview[] = reviews
      .flatMap(({ row, proposals }) =>
        proposals.map((proposal) => ({
          event_id: row.event_id,
          group_id: proposal.proposal_id,
          venue_name: row.venue_name,
          timezone: row.timezone,
          starts_at: row.starts_at,
          sets: proposal.sets,
          submitter_name: proposal.submitted_by_name,
          deadline_at: proposal.review_deadline_at
        }))
      )
      .sort((a, b) => Date.parse(a.deadline_at) - Date.parse(b.deadline_at));
    if (partial && waiting.length === 0) return { status: 'unavailable' };
    return { status: 'ok', items: waiting.slice(0, SHOWN), total: waiting.length, partial };
  } catch (error) {
    if (isSessionLoss(error)) throw toClientError(error);
    noteFailure(error);
    return { status: 'unavailable' };
  }
}
