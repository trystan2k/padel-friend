import { callerParticipation } from './match-card-model';
import type { MatchEventListItem } from './match-contracts';

/** The first two sections of My matches, read from more than the first page. */
export type MyMatchesLead = {
  reply: MatchEventListItem[];
  next: MatchEventListItem | null;
};

/** A pending invitation or a place to confirm again. An answered invitation is never one. */
export function needsReply(event: MatchEventListItem): boolean {
  if (event.status !== 'open') return false;
  const participation = callerParticipation(event);
  return participation === null
    ? event.caller_invitation?.effective_status === 'pending'
    : participation === 'reconfirmation_required';
}

/** A match the player has a confirmed place in: the first one is the next match. */
export function isNextMatch(event: MatchEventListItem): boolean {
  return event.status === 'open' && !event.is_past && callerParticipation(event) === 'playing';
}

/** Every match once: needs a reply, next match, then the rest in list order. */
export function mySections(lead: MyMatchesLead, items: MatchEventListItem[]) {
  const seen = new Set<string>();
  const once = (event: MatchEventListItem) => {
    if (seen.has(event.event_id)) return false;
    seen.add(event.event_id);
    return true;
  };
  const reply = [...lead.reply, ...items.filter(needsReply)].filter(once);
  const next = lead.next ?? items.find(isNextMatch) ?? null;
  if (next) seen.add(next.event_id);
  return { reply, next, rest: items.filter(once) };
}
