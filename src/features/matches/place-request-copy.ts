/** The text of the codes `place-request-rules.ts` returns. Names arrive as they are to be shown. */
import type { TFunction } from 'i18next';
import type {
  AnswerEffect,
  AnswerOutcome,
  FitLine,
  RequestFlag,
  SummaryText,
  SummaryTitle
} from './place-request-rules';

const KEY = 'matchRegistration.requests';

export function summaryTitleCopy(t: TFunction, title: SummaryTitle): string {
  switch (title.code) {
    case 'requests_for_places':
      // Two counts need two plurals: each part is translated, and the pattern that joins them too.
      return t(`${KEY}.summary.requestsForPlaces`, {
        requests: t(`${KEY}.summary.requests`, { count: title.requests }),
        places: t(`${KEY}.summary.places`, { count: title.places })
      });
    case 'requests':
      return t(`${KEY}.summary.requests`, { count: title.requests });
    case 'group_full':
      return t(`${KEY}.summary.groupFull`);
    case 'match_full':
      return t(`${KEY}.summary.matchFull`);
    case 'all_answered':
      return t(`${KEY}.summary.allAnswered`);
    default:
      return t(`${KEY}.summary.closed`);
  }
}

export function summaryTextCopy(t: TFunction, text: SummaryText): string {
  switch (text.code) {
    case 'first_in':
      return t(`${KEY}.text.firstIn`);
    case 'room_for_all':
      return t(`${KEY}.text.roomForAll`);
    case 'approved':
      return t(`${KEY}.text.approved`, { name: text.name });
    case 'approved_reserve':
      return t(`${KEY}.text.approvedReserve`, { name: text.name, position: text.position });
    case 'changed':
      return t(`${KEY}.text.changed`, { name: text.name });
    case 'reserve_left':
      return t(`${KEY}.text.reserveLeft`, { count: text.requests });
    case 'full_left':
      return t(`${KEY}.text.fullLeft`, { count: text.requests });
    case 'no_group':
      return t('matches.detail.action.noGroup');
    case 'new_here':
      return t(`${KEY}.text.newHere`);
    case 'ended':
      return t(`${KEY}.text.ended`, { count: text.requests });
    default:
      return t(`${KEY}.text.closedAnswered`);
  }
}

/** The line and icon of an open card. `average` is written by the caller's level formatter. */
export function fitCopy(
  t: TFunction,
  fit: FitLine,
  name: string,
  formatLevel: (level: number) => string
): { icon: 'scale' | 'list-ordered'; text: string } {
  const icon =
    fit.code === 'reserve' || fit.code === 'no_group' || fit.code === 'full'
      ? 'list-ordered'
      : 'scale';
  const text = (() => {
    switch (fit.code) {
      case 'average':
        return t(`${KEY}.fit.average`, { name, average: formatLevel(fit.average) });
      case 'completes':
        return t(`${KEY}.fit.completes`, { name });
      case 'takes':
        return t(`${KEY}.fit.takes`, { name, count: fit.places });
      case 'starts_next':
        return t(`${KEY}.fit.startsNext`, { name, group: fit.group });
      case 'reserve':
        return fit.position === 1
          ? t(`${KEY}.fit.reserveFirst`, { name })
          : t(`${KEY}.fit.reserve`, { name, position: fit.position });
      case 'no_group':
        return t('matches.detail.action.noGroup');
      default:
        return t(`${KEY}.fit.full`, { name });
    }
  })();
  return { icon, text };
}

export function flagCopy(
  t: TFunction,
  flag: Exclude<RequestFlag, { code: 'provisional' }>,
  formatBound: (level: number) => string
): string {
  switch (flag.code) {
    case 'guest':
      return t(`${KEY}.flags.guest`);
    case 'no_level':
      return t(`${KEY}.flags.noLevel`);
    default:
      return t(`${KEY}.flags.${flag.code === 'above_range' ? 'above' : 'below'}`, {
        min: formatBound(flag.min),
        max: formatBound(flag.max)
      });
  }
}

/** The fact of an invitation about the place a yes gives; `takes` does not name the invited. */
export function invitationPlaceCopy(
  t: TFunction,
  effect: AnswerEffect,
  /** The organizer still decides after the yes, so the place is said as a condition. */
  approval = false
): string {
  const key = `matches.invitations.${approval ? 'placeIfApproved' : 'place'}`;
  switch (effect.kind) {
    case 'completes':
      return t(`${key}.lastPlace`);
    case 'takes':
      return t(`${key}.onePlace`);
    case 'starts_next':
      return t(`${key}.startsNext`, { group: effect.group });
    case 'reserve':
      return effect.canFormGroup
        ? t(`${key}.reserve`, { position: effect.position })
        : t('matches.detail.action.noGroup');
    default:
      return t('matches.invitations.place.full');
  }
}

/** A compact card: an answered request, one that ran out of time, or one that can't be added. */
export function outcomeCopy(
  t: TFunction,
  outcome: AnswerOutcome | { kind: 'ineligible' } | { kind: 'ended' },
  name: string
): {
  state: 'approved' | 'declined' | 'unavailable' | 'expired';
  title: string;
  note: string;
  pill: string;
} {
  const card = (
    state: 'approved' | 'declined' | 'unavailable' | 'expired',
    title: string,
    note: string
  ) => ({
    state,
    title: t(`${KEY}.answer.${title}`, {
      name,
      ...(outcome.kind === 'reserve' && { position: outcome.position })
    }),
    note,
    pill: t(`${KEY}.pill.${state === 'unavailable' ? 'changed' : state}`)
  });
  const note = (key: string) => t(`${KEY}.answer.${key}`);
  switch (outcome.kind) {
    case 'in_group':
      return card('approved', 'in', t(`${KEY}.answer.group`, { group: outcome.group }));
    case 'reserve':
      // A position the server did not send is left out of the title.
      return outcome.position === null
        ? card('approved', 'approved', note('moveUp'))
        : card('approved', 'reserve', note(outcome.position === 1 ? 'first' : 'moveUp'));
    case 'approved':
      return card('approved', 'approved', note('mustConfirm'));
    case 'not_playing':
      return card('approved', 'approved', note('notFilled'));
    case 'declined':
      return card('declined', 'declined', note('told'));
    case 'expired':
      return card('expired', 'expired', note('told'));
    // Nobody has been told yet: the expiry has not run.
    case 'ended':
      return card('expired', 'expired', t('matches.detail.registrationClosed'));
    default:
      return card('unavailable', 'ineligible', note('qualify'));
  }
}
