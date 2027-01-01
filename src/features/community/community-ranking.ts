import { isParticipantRef } from '../../lib/participant-ref';

/** One ranked member. Equal levels share a `position` (1, 2, 2, 4). */
export type CommunityRankingRow = {
  player_id: string;
  display_name: string | null;
  position: number;
  level: number;
  /** Reliability below 50%; the exact value of another player is never returned. */
  provisional: boolean;
  competitive_matches: number;
  /** Places moved since the previous ranked place: positive is up, null is new or unknown. */
  movement: number | null;
  is_self: boolean;
};

export type CommunityRankingCursor = { level: number; player_id: string };

export type CommunityRanking = {
  /** Ranked members of the whole community, not of the page. */
  total: number;
  /** Active members without a level. */
  unranked: number;
  /** A level can change between two pages, so callers drop doubled players by id. */
  entries: CommunityRankingRow[];
  /** The caller and the neighbours: first page only, null on later pages or without a level. */
  self: CommunityRankingRow | null;
  /** Nearest row with a higher place. */
  ahead: CommunityRankingRow | null;
  /** Nearest row with a lower place. */
  behind: CommunityRankingRow | null;
  /** Another member who shares the caller's place. */
  tied: CommunityRankingRow | null;
  next_cursor: CommunityRankingCursor | null;
};

export type CommunityRankingInput = {
  community_id: string;
  cursor?: CommunityRankingCursor | null;
  limit?: number;
};

export const COMMUNITY_RANKING_PAGE_MAX = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function record(value: unknown, fail: () => never): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fail();
  return Object.fromEntries(Object.entries(value));
}

function invalidInput(): never {
  throw new Error('INVALID_RANKING_INPUT');
}

function inputLevel(value: unknown): number {
  return typeof value === 'number' && value >= 0 && value <= 7 ? value : invalidInput();
}

function inputId(value: unknown): string {
  return typeof value === 'string' && UUID.test(value) ? value : invalidInput();
}

export function validateCommunityRankingInput(value: unknown): CommunityRankingInput {
  const data = record(value, invalidInput);
  if (Object.keys(data).some((key) => !['community_id', 'cursor', 'limit'].includes(key)))
    return invalidInput();
  const input: CommunityRankingInput = { community_id: inputId(data.community_id) };
  if (data.cursor !== undefined && data.cursor !== null) {
    const cursor = record(data.cursor, invalidInput);
    if (Object.keys(cursor).length !== 2) return invalidInput();
    input.cursor = { level: inputLevel(cursor.level), player_id: inputId(cursor.player_id) };
  }
  if (data.limit !== undefined) {
    const limit = data.limit;
    if (
      typeof limit !== 'number' ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > COMMUNITY_RANKING_PAGE_MAX
    )
      return invalidInput();
    input.limit = limit;
  }
  return input;
}

function invalid(): never {
  throw new Error('INVALID_RANKING_RESPONSE');
}
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> {
  const data = record(value, invalid);
  if (Object.keys(data).length !== keys.length || keys.some((key) => !Object.hasOwn(data, key)))
    return invalid();
  return data;
}
function integer(value: unknown, minimum: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum
    ? value
    : invalid();
}
function level(value: unknown): number {
  return typeof value === 'number' && value >= 0 && value <= 7 ? value : invalid();
}
function flag(value: unknown): boolean {
  return typeof value === 'boolean' ? value : invalid();
}
function playerId(value: unknown): string {
  return isParticipantRef(value) ? value : invalid();
}

const ROW_KEYS = [
  'player_id',
  'display_name',
  'position',
  'level',
  'provisional',
  'competitive_matches',
  'movement',
  'is_self'
] as const;

function decodeRow(value: unknown): CommunityRankingRow {
  const data = exact(value, ROW_KEYS);
  const name = data.display_name;
  if (name !== null && typeof name !== 'string') return invalid();
  const movement = data.movement;
  if (movement !== null && (typeof movement !== 'number' || !Number.isSafeInteger(movement)))
    return invalid();
  return {
    player_id: playerId(data.player_id),
    display_name: name,
    position: integer(data.position, 1),
    level: level(data.level),
    provisional: flag(data.provisional),
    competitive_matches: integer(data.competitive_matches, 0),
    movement,
    is_self: flag(data.is_self)
  };
}

const rowOrNull = (value: unknown) => (value === null ? null : decodeRow(value));

function decodeCursor(value: unknown): CommunityRankingCursor | null {
  if (value === null) return null;
  const data = exact(value, ['level', 'player_id']);
  return { level: level(data.level), player_id: playerId(data.player_id) };
}

export function decodeCommunityRanking(value: unknown): CommunityRanking {
  const data = exact(value, [
    'total',
    'unranked',
    'entries',
    'self',
    'ahead',
    'behind',
    'tied',
    'next_cursor'
  ]);
  if (!Array.isArray(data.entries)) return invalid();
  return {
    total: integer(data.total, 0),
    unranked: integer(data.unranked, 0),
    entries: data.entries.map(decodeRow),
    self: rowOrNull(data.self),
    ahead: rowOrNull(data.ahead),
    behind: rowOrNull(data.behind),
    tied: rowOrNull(data.tied),
    next_cursor: decodeCursor(data.next_cursor)
  };
}
