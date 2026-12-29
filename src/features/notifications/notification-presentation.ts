import type { GlyphTileTone } from '../../components/ui/GlyphTile/GlyphTile';
import type { IconName } from '../../components/ui/Icon/Icon';
import type en from '../../locales/en/translation.json';

export type NotificationKind = keyof (typeof en)['notifications']['kinds'];

/** The button of a notice that needs an answer. `decide` answers in the list itself. */
export type NotificationAction =
  | 'decide'
  | 'reviewResult'
  | 'openMatch'
  | 'openResult'
  | 'viewInvitation'
  | 'reviewRequest';

type Presentation = {
  icon: IconName;
  tone: GlyphTileTone;
  /** The tone while the notice still needs an answer, when it differs. */
  waitingTone?: GlyphTileTone;
  action?: NotificationAction;
};

const row = (
  icon: IconName,
  tone: GlyphTileTone,
  extra?: Pick<Presentation, 'waitingTone' | 'action'>
): Presentation => ({ icon, tone, ...extra });

const review = row('clipboard-check', 'amber', { action: 'reviewResult' });
const invitation = (action: NotificationAction) =>
  row('mail', 'neutral', { waitingTone: 'amber', action });

// Icons summarize the notice kind, not the current match state. Text stays the accessible source.
export const NOTIFICATION_PRESENTATION: Readonly<Record<NotificationKind, Presentation>> = {
  community_invitation: invitation('viewInvitation'),
  community_membership_approved: row('check', 'green'),
  community_membership_denied: row('x', 'red'),
  community_membership_removed: row('user-minus', 'red'),
  community_role_changed: row('users', 'neutral'),
  league_started: row('trophy', 'green'),
  league_closed: row('trophy', 'green'),
  league_standings_published: row('trophy', 'green'),
  league_standings_amended: row('trophy', 'green'),
  level_review_submitted: row('scale', 'neutral'),
  level_review_requested: row('scale', 'amber', { action: 'reviewRequest' }),
  level_review_approved: row('scale', 'green'),
  level_review_rejected: row('scale', 'neutral'),
  rating_changed: row('scale', 'neutral'),
  match_event_published: row('calendar-plus', 'green'),
  match_event_invitation: invitation('openMatch'),
  match_event_updated: row('calendar-clock', 'neutral', {
    waitingTone: 'amber',
    action: 'openMatch'
  }),
  match_event_cancelled: row('calendar-x', 'red'),
  match_event_ownership_transferred: row('users', 'neutral'),
  match_reconfirmation_required: row('calendar-clock', 'neutral', {
    waitingTone: 'amber',
    action: 'openMatch'
  }),
  match_reconfirmation_expired: row('lock', 'neutral'),
  match_invitation_accepted: row('check', 'green'),
  match_invitation_declined: row('x', 'neutral'),
  match_invitation_expired: row('lock', 'neutral'),
  // The requester's avatar replaces the icon when the match is readable.
  match_registration_requested: row('users', 'neutral', { action: 'decide' }),
  match_registration_approved: row('check', 'green'),
  match_registration_playing: row('check', 'green'),
  match_registration_reconfirmed: row('check', 'green'),
  match_registration_quartet_complete: row('users', 'green'),
  match_registration_promoted: row('arrow-up', 'green'),
  match_registration_reserve: row('list-ordered', 'neutral'),
  // Never stored: a reserve notice shown while the caller's group can still be completed.
  match_registration_filling: row('hourglass', 'neutral'),
  // Never stored: a reserve notice whose caller has since moved into a group.
  match_registration_joined: row('check', 'green'),
  match_registration_rejected: row('x', 'red'),
  match_registration_expired: row('lock', 'neutral'),
  match_registration_not_playing: row('calendar-x', 'neutral'),
  match_registration_withdrawn: row('log-out', 'neutral'),
  match_registration_removed: row('user-minus', 'red'),
  match_registration_group_changed: row('users', 'neutral'),
  result_review_needed: review,
  result_deadline_reminder: review,
  result_entry_ready: row('clipboard-check', 'amber', { action: 'openMatch' }),
  result_added: row('clipboard-check', 'neutral'),
  result_corrected: row('clipboard-check', 'neutral'),
  result_confirmed: row('check', 'green'),
  result_disputed: row('git-compare-arrows', 'amber', { action: 'openResult' }),
  result_amendment_requested: row('git-compare-arrows', 'amber', { action: 'openResult' }),
  result_amendment_accepted: row('check', 'green'),
  result_amendment_rejected: row('x', 'red'),
  result_amendment_resolved: row('clipboard-check', 'neutral'),
  result_repair_queued: row('history', 'neutral'),
  result_repair_applied: row('check', 'green'),
  result_repair_failed: row('x', 'red')
};

const FALLBACK: Presentation = row('bell', 'neutral');

function isNotificationKind(kind: string): kind is NotificationKind {
  return Object.hasOwn(NOTIFICATION_PRESENTATION, kind);
}

export function notificationPresentation(kind: string, waiting = false) {
  const found = isNotificationKind(kind) ? NOTIFICATION_PRESENTATION[kind] : FALLBACK;
  return {
    icon: found.icon,
    tone: (waiting && found.waitingTone) || found.tone,
    action: found.action
  };
}
