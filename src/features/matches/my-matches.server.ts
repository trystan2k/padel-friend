import { assertSession } from '../../lib/session-loss.server';
import type { PlayerClient } from '../player/player.server';
import type { MatchEventListItem, MatchEventRpcListRow } from './match-contracts';
import { decodeMatchRpcListRows } from './match-decoders';
import { isNextMatch, needsReply, type MyMatchesLead } from './my-matches-model';

const PAGE = 50;
const MAX_PAGES = 4;
/** The rows of the first screen, as on the other tabs. */
const SHOWN = 20;

export type MyMatchesPage = MyMatchesLead & {
  items: MatchEventListItem[];
  next_cursor: string | null;
  as_of: string | null;
};

/** The list draws no venue photo, so none is signed. */
function listItem({
  photo_path: _photo,
  cursor: _cursor,
  as_of: _asOf,
  ...row
}: MatchEventRpcListRow): MatchEventListItem {
  return { ...row, photo_url: null };
}

/**
 * The caller's upcoming matches from one `as_of`, in bounded pages, so that an invitation or the
 * next match on a later page still comes first. A failed later page keeps what was read; "Load
 * more" continues from the shown rows.
 */
export async function readMyMatches(
  client: PlayerClient,
  input: { communityId: string | null; asOf: string }
): Promise<MyMatchesPage> {
  const rows: MatchEventRpcListRow[] = [];
  let complete = false;
  let cursor = '';
  for (let page = 0; page < MAX_PAGES && !complete; page += 1) {
    const { data, error } = await client.rpc('list_match_events', {
      p_entry: 'my',
      ...(input.communityId ? { p_community_id: input.communityId } : {}),
      p_cursor: cursor,
      p_limit: PAGE,
      p_as_of: input.asOf
    });
    assertSession(error);
    if (error) {
      if (page === 0) throw new Error('MATCH_LIST_UNAVAILABLE');
      break;
    }
    const batch = decodeMatchRpcListRows(data);
    rows.push(...batch);
    complete = batch.length < PAGE;
    cursor = batch.at(-1)?.cursor ?? cursor;
  }
  const shown = rows.slice(0, SHOWN);
  const next = rows.map(listItem).find(isNextMatch) ?? null;
  return {
    reply: rows.map(listItem).filter(needsReply),
    next,
    items: shown.map(listItem),
    next_cursor: rows.length > SHOWN || !complete ? (shown.at(-1)?.cursor ?? null) : null,
    as_of: rows[0]?.as_of ?? null
  };
}
