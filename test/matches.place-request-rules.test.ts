import { describe, expect, it } from 'vitest';
import { createI18n } from '../src/i18n/config';
import { sentAgo } from '../src/features/matches/match-detail-format';
import {
  matchRegistrationErrorKey,
  placeAnswerErrorKey
} from '../src/features/matches/match-registration-error-copy';
import {
  fitCopy,
  flagCopy,
  invitationPlaceCopy,
  outcomeCopy,
  summaryTextCopy,
  summaryTitleCopy
} from '../src/features/matches/place-request-copy';
import {
  answerEffect,
  answerOutcome,
  approveAction,
  averageWith,
  claimRequest,
  fitLine,
  requestFlags,
  requestsSummary,
  type AnswerEffect,
  type PlaceCounts
} from '../src/features/matches/place-request-rules';

const locales = ['en', 'es', 'pt-BR'] as const;
const level = (value: number) => value.toFixed(2);

/** The counts the server gives when nobody must reconfirm. */
function counts(accepted: number, maximum: number | null): PlaceCounts {
  const playing =
    Math.floor(Math.min(accepted, maximum === null ? accepted : maximum - (maximum % 4)) / 4) * 4;
  return {
    accepted_count: accepted,
    playing_count: playing,
    reserve_count: accepted - playing,
    maximum_registrations: maximum
  };
}

/** PAF-312's table, read from the top. */
function expected({
  accepted_count: accepted,
  playing_count: playing,
  reserve_count: waiting,
  maximum_registrations: maximum = null
}: PlaceCounts): AnswerEffect {
  if (maximum !== null && accepted >= maximum) return { kind: 'full', limit: maximum };
  const fits = maximum === null || playing + 4 <= maximum;
  if (!fits) return { kind: 'reserve', position: waiting + 1, canFormGroup: (maximum ?? 4) >= 4 };
  const group = playing / 4 + 1;
  if (waiting === 3) return { kind: 'completes', group, places: 1 };
  const places = 4 - waiting;
  return waiting === 0 && playing >= 4
    ? { kind: 'starts_next', group, places }
    : { kind: 'takes', group, places };
}

describe('the effect of a yes', () => {
  const cases = [null, 4, 6, 8, 12].flatMap((maximum) =>
    Array.from({ length: 13 }, (_, accepted) => [accepted, maximum] as const).filter(
      ([accepted]) => maximum === null || accepted <= maximum
    )
  );

  it.each(cases)('with %i accepted and a maximum of %s', (accepted, maximum) => {
    const input = counts(accepted, maximum);
    expect(answerEffect(input)).toEqual(expected(input));
  });

  it('puts the next player on reserve 1 when 4 play under a maximum of 6', () => {
    expect(answerEffect(counts(4, 6))).toEqual({
      kind: 'reserve',
      position: 1,
      canFormGroup: true
    });
    expect(approveAction(answerEffect(counts(4, 6)))).toBe('reserve');
  });

  it('forms no group under a maximum of less than 4', () => {
    for (const maximum of [1, 2, 3]) {
      expect(answerEffect(counts(maximum - 1, maximum))).toMatchObject({
        kind: 'reserve',
        canFormGroup: false
      });
      expect(answerEffect(counts(maximum, maximum))).toEqual({ kind: 'full', limit: maximum });
    }
  });

  it('never promises a place held by a player who must reconfirm', () => {
    // Four hold places under a maximum of 6, one of them unconfirmed: the server ranks three.
    expect(
      answerEffect({
        accepted_count: 4,
        playing_count: 0,
        reserve_count: 3,
        maximum_registrations: 6
      })
    ).toEqual({ kind: 'reserve', position: 4, canFormGroup: true });
    // The limit still counts them, so only one more fits.
    expect(
      answerEffect({
        accepted_count: 7,
        playing_count: 4,
        reserve_count: 1,
        maximum_registrations: 8
      })
    ).toEqual({ kind: 'takes', group: 2, places: 1 });
  });

  it('offers no approval at the limit', () => {
    expect(approveAction(answerEffect(counts(4, 4)))).toBeNull();
    expect(approveAction(answerEffect(counts(1, null)))).toBe('approve');
  });
});

describe('the fit line', () => {
  it('shows the average only when every player has a level and the group has players', () => {
    expect(averageWith([3.82, 3.78], 3.6)).toBe(3.73);
    // Hundredths: 3.695 rounds up.
    expect(averageWith([3.69], 3.7)).toBe(3.7);
    expect(averageWith([3.82, null], 3.6)).toBeNull();
    expect(averageWith([3.82], null)).toBeNull();
    expect(averageWith([], 3.6)).toBeNull();
    expect(averageWith([0], 0)).toBe(0);
  });

  it.each([
    [counts(2, null), 3.73, { code: 'average', average: 3.73 }],
    [counts(2, null), null, { code: 'takes', places: 2 }],
    [counts(3, null), null, { code: 'completes' }],
    [counts(3, null), 3.5, { code: 'average', average: 3.5 }],
    [counts(4, null), 3.5, { code: 'starts_next', group: 2 }],
    [counts(4, 6), 3.5, { code: 'reserve', position: 1 }],
    [counts(2, 3), null, { code: 'no_group' }],
    [counts(4, 4), 3.5, { code: 'full' }]
  ])('follows the effect', (input, average, fit) => {
    expect(fitLine(answerEffect(input), average)).toEqual(fit);
  });
});

describe('the claim place', () => {
  const request = (attempt_id: string, requested_at: string, eligible = true) => ({
    attempt_id,
    requested_at,
    eligible
  });
  const requests = [
    request('c', '2026-09-27T10:05:00Z'),
    request('b', '2026-09-27T10:00:00Z'),
    request('a', '2026-09-27T10:00:00Z', false)
  ];

  it('takes the oldest request that can be approved for a place', () => {
    expect(claimRequest(requests, answerEffect(counts(2, null)))?.attempt_id).toBe('b');
  });

  it('stays empty at the limit, for the reserve queue and when nobody qualifies', () => {
    expect(claimRequest(requests, answerEffect(counts(4, 4)))).toBeNull();
    expect(claimRequest(requests, answerEffect(counts(4, 6)))).toBeNull();
    expect(claimRequest([requests[2]!], answerEffect(counts(2, null)))).toBeNull();
  });
});

describe('the summary of the page', () => {
  const open = (count: number, eligible = true) =>
    Array.from({ length: count }, () => ({ eligible }));
  const summary = (
    input: Partial<Parameters<typeof requestsSummary>[0]> & { counts: PlaceCounts }
  ) => requestsSummary({ open: [], answered: [], closed: false, ...input });

  it('has nothing to say about a match that never had a request', () => {
    expect(summary({ counts: counts(2, null) })).toBeNull();
    expect(summary({ counts: counts(2, null), closed: true })).toBeNull();
  });

  it('speaks of competition only when there are more requests than places', () => {
    expect(summary({ counts: counts(2, null), open: open(3) })).toEqual({
      title: { code: 'requests_for_places', requests: 3, places: 2 },
      text: { code: 'first_in' }
    });
    expect(summary({ counts: counts(2, null), open: open(2) })?.text).toEqual({
      code: 'room_for_all'
    });
  });

  it('caps the places by the maximum and never counts 0', () => {
    expect(
      summary({
        counts: { accepted_count: 7, playing_count: 4, reserve_count: 1, maximum_registrations: 8 },
        open: open(2)
      })?.title
    ).toEqual({ code: 'requests_for_places', requests: 2, places: 1 });
    for (const maximum of [null, 4, 6, 8, 12])
      for (let accepted = 0; accepted <= (maximum ?? 12); accepted += 1) {
        const title = summary({ counts: counts(accepted, maximum), open: open(2) })!.title;
        expect('places' in title ? title.places : 1).toBeGreaterThan(0);
      }
  });

  it('leaves out a request that cannot be added, unless nothing else is open', () => {
    const input = { counts: counts(3, null) };
    expect(summary({ ...input, open: [...open(1), ...open(1, false)] })?.title).toMatchObject({
      requests: 1
    });
    expect(summary({ ...input, open: open(1, false) })?.title).toMatchObject({ requests: 1 });
  });

  it.each([
    [
      { kind: 'approved', name: 'Mariana' },
      { code: 'approved', name: 'Mariana' }
    ],
    [
      { kind: 'approved_reserve', name: 'Mariana', position: 2 },
      { code: 'approved_reserve', name: 'Mariana', position: 2 }
    ],
    [
      { kind: 'changed', name: 'Rafa' },
      { code: 'changed', name: 'Rafa' }
    ]
  ] as const)('says what happened last (%o)', (last, text) => {
    expect(summary({ counts: counts(2, null), open: open(2), last })?.text).toEqual(text);
  });

  it('names the reserve queue, the limit and a maximum that forms no group', () => {
    const last = { kind: 'approved', name: 'Rafa' } as const;
    expect(summary({ counts: counts(4, 6), open: open(1), last })).toEqual({
      title: { code: 'group_full' },
      text: { code: 'reserve_left', requests: 1 }
    });
    expect(summary({ counts: counts(4, 4), open: open(2), last })).toEqual({
      title: { code: 'match_full' },
      text: { code: 'full_left', requests: 2 }
    });
    expect(summary({ counts: counts(1, 3), open: open(2) })).toEqual({
      title: { code: 'requests', requests: 2 },
      text: { code: 'no_group' }
    });
    const changed = { kind: 'changed', name: 'Rafa' } as const;
    expect(summary({ counts: counts(4, 4), open: open(1), last: changed })?.text.code).toBe(
      'changed'
    );
    expect(summary({ counts: counts(4, 6), open: open(1), last: changed })?.text.code).toBe(
      'changed'
    );
  });

  it('ends with everyone answered or registration closed', () => {
    const answered = [{ outcome: 'accepted' }, { outcome: 'expired' }] as const;
    expect(summary({ counts: counts(3, null), answered: [...answered] })?.title.code).toBe(
      'all_answered'
    );
    expect(
      summary({ counts: counts(3, null), open: open(1), answered: [...answered], closed: true })
    ).toEqual({ title: { code: 'closed' }, text: { code: 'ended', requests: 2 } });
    expect(
      summary({ counts: counts(3, null), answered: [{ outcome: 'rejected' }], closed: true })?.text
    ).toEqual({ code: 'closed_answered' });
  });
});

describe('the flags of a request', () => {
  const range = { restriction_enabled: true, min_level: 3, max_level: 4 };
  const request = (display_level: number | null, over = {}) => ({
    registration_source: 'member' as const,
    display_level,
    is_provisional: false,
    ...over
  });

  it('flags nothing for a member inside the range, limits included', () => {
    for (const inside of [3, 3.5, 4]) expect(requestFlags(request(inside), range)).toEqual([]);
  });

  it('flags levels outside the range and a missing level, without making it a number', () => {
    expect(requestFlags(request(4.01), range)).toEqual([{ code: 'above_range', min: 3, max: 4 }]);
    expect(requestFlags(request(2.99), range)).toEqual([{ code: 'below_range', min: 3, max: 4 }]);
    expect(requestFlags(request(null), range)).toEqual([{ code: 'no_level' }]);
    expect(requestFlags(request(null), { ...range, restriction_enabled: false })).toEqual([]);
  });

  it('keeps every flag of a guest above the range who is provisional', () => {
    expect(
      requestFlags(request(4.5, { registration_source: 'guest', is_provisional: true }), range).map(
        (flag) => flag.code
      )
    ).toEqual(['guest', 'above_range', 'provisional']);
  });
});

describe('the outcome of an answer', () => {
  const accepted = (participation: 'playing' | 'reserve' | 'reserve_not_playing' | null) => ({
    outcome: 'accepted' as const,
    participation,
    group_number: participation === 'playing' ? 1 : null,
    reserve_position: participation === 'reserve' ? 2 : null
  });
  const server = (playing_count: number, maximum_registrations: number | null = null) => ({
    playing_count,
    maximum_registrations
  });

  it('tells a place in a group, also a filling one, from the reserve queue', () => {
    expect(answerOutcome(accepted('playing'), server(4))).toEqual({
      kind: 'in_group',
      group: 1,
      filling: false
    });
    expect(answerOutcome(accepted('reserve'), server(4))).toEqual({
      kind: 'in_group',
      group: 2,
      filling: true
    });
    expect(answerOutcome(accepted('reserve'), server(4, 6))).toEqual({
      kind: 'reserve',
      position: 2
    });
  });

  it.each([
    [accepted(null), 'approved'],
    [accepted('reserve_not_playing'), 'not_playing'],
    [{ outcome: 'rejected' as const, participation: null }, 'declined'],
    [{ outcome: 'expired' as const, participation: null }, 'expired']
  ])('reads %o', (answer, kind) => {
    expect(answerOutcome(answer, server(4)).kind).toBe(kind);
  });
});

describe('the texts', () => {
  const t = (locale: (typeof locales)[number]) => createI18n(locale).t;

  it('builds the title from two plurals', () => {
    const title = (locale: (typeof locales)[number], requests: number, places: number) =>
      summaryTitleCopy(t(locale), { code: 'requests_for_places', requests, places });
    expect(title('en', 3, 2)).toBe('3 requests for 2 places');
    expect(title('en', 1, 1)).toBe('1 request for 1 place');
    expect(title('en', 2, 1)).toBe('2 requests for 1 place');
    expect(title('es', 1, 2)).toBe('1 solicitud para 2 plazas');
    expect(title('es', 3, 1)).toBe('3 solicitudes para 1 plaza');
    expect(title('pt-BR', 1, 2)).toBe('1 pedido para 2 vagas');
    expect(title('pt-BR', 3, 1)).toBe('3 pedidos para 1 vaga');
  });

  it.each([
    ['en', '0 requests', '1 request', '4 requests'],
    ['es', '0 solicitudes', '1 solicitud', '4 solicitudes'],
    // CLDR reads 0 as singular in Portuguese; no title ever counts 0.
    ['pt-BR', '0 pedido', '1 pedido', '4 pedidos']
  ] as const)('counts 0, 1 and many in %s', (locale, none, one, many) => {
    const translate = t(locale);
    expect(
      [0, 1, 4].map((requests) => summaryTitleCopy(translate, { code: 'requests', requests }))
    ).toEqual([none, one, many]);
    for (const count of [0, 1, 4]) {
      for (const code of ['reserve_left', 'full_left', 'ended'] as const)
        expect(summaryTextCopy(translate, { code, requests: count })).toContain(`${count} `);
      for (const key of ['entry.count', 'limit'])
        expect(translate(`matchRegistration.requests.${key}`, { count })).toContain(`${count}`);
      expect(translate('matches.invitations.filling', { count })).toContain(`${count} `);
    }
  });

  /** Every sentence the codes can give. */
  function sentences(locale: (typeof locales)[number]): string[] {
    const translate = t(locale);
    const name = 'Alex';
    const effects = [
      counts(3, null),
      counts(2, null),
      counts(4, null),
      counts(4, 6),
      counts(1, 3),
      counts(4, 4)
    ].map(answerEffect);
    const outcomes = [
      { kind: 'in_group', group: 1, filling: true },
      { kind: 'reserve', position: 1 },
      { kind: 'reserve', position: 2 },
      { kind: 'reserve', position: null },
      { kind: 'approved' },
      { kind: 'not_playing' },
      { kind: 'declined' },
      { kind: 'expired' },
      { kind: 'ended' },
      { kind: 'ineligible' }
    ] as const;
    return [
      ...(['group_full', 'match_full', 'all_answered', 'closed'] as const).map((code) =>
        summaryTitleCopy(translate, { code })
      ),
      ...(['first_in', 'room_for_all', 'no_group', 'new_here', 'closed_answered'] as const).map(
        (code) => summaryTextCopy(translate, { code })
      ),
      summaryTextCopy(translate, { code: 'approved', name }),
      summaryTextCopy(translate, { code: 'approved_reserve', name, position: 2 }),
      summaryTextCopy(translate, { code: 'changed', name }),
      ...effects.flatMap((effect) => [
        fitCopy(translate, fitLine(effect, null), name, level).text,
        invitationPlaceCopy(translate, effect)
      ]),
      fitCopy(translate, fitLine(answerEffect(counts(4, null)), null), name, level).text,
      fitCopy(translate, { code: 'reserve', position: 3 }, name, level).text,
      fitCopy(translate, { code: 'average', average: 3.7 }, name, level).text,
      ...requestFlags(
        { registration_source: 'guest', display_level: 5, is_provisional: false },
        { restriction_enabled: true, min_level: 3, max_level: 4 }
      ).flatMap((flag) => (flag.code === 'provisional' ? [] : [flagCopy(translate, flag, level)])),
      flagCopy(translate, { code: 'below_range', min: 3, max: 4 }, level),
      flagCopy(translate, { code: 'no_level' }, level),
      ...outcomes.flatMap((outcome) => {
        const card = outcomeCopy(translate, outcome, name);
        return [card.title, card.note, card.pill];
      })
    ];
  }

  it.each(locales)('has every sentence in %s, with its values filled in', (locale) => {
    for (const text of sentences(locale)) {
      expect(text).toBeTruthy();
      expect(text).not.toMatch(/\{\{|matchRegistration\.|matches\./);
    }
  });

  it('never says "playing" for an incomplete group', () => {
    const translate = t('en');
    const incomplete = [counts(1, null), counts(3, null), counts(4, null)].map(answerEffect);
    const text = [
      ...incomplete.flatMap((effect) => [
        fitCopy(translate, fitLine(effect, null), 'Alex', level).text,
        invitationPlaceCopy(translate, effect)
      ]),
      outcomeCopy(translate, { kind: 'in_group', group: 1, filling: true }, 'Alex').title,
      summaryTextCopy(translate, { code: 'approved', name: 'Alex' })
    ];
    for (const sentence of text) expect(sentence).not.toMatch(/\bplaying\b/i);
  });

  it('picks the card of each answer', () => {
    const translate = t('en');
    expect(outcomeCopy(translate, { kind: 'reserve', position: 1 }, 'Beatriz')).toEqual({
      state: 'approved',
      title: 'Beatriz is reserve 1',
      note: 'First to move up',
      pill: 'Approved'
    });
    expect(outcomeCopy(translate, { kind: 'ineligible' }, 'Rafa')).toEqual({
      state: 'unavailable',
      title: "Rafa can't be added",
      note: 'They no longer qualify',
      pill: 'Changed'
    });
    // Nobody has been told before the expiry runs.
    expect(outcomeCopy(translate, { kind: 'ended' }, 'Rafa').note).not.toContain('told');
  });

  it('gives the organizer their own text for a failed answer', () => {
    const translate = t('en');
    expect(translate(placeAnswerErrorKey('full'))).toBe('The match is full.');
    expect(translate(placeAnswerErrorKey('unavailable'))).toBe('Could not save. Try again.');
    expect(translate(placeAnswerErrorKey())).toBe('Could not save. Try again.');
    expect(translate(matchRegistrationErrorKey('full'))).toContain('Your request');
  });

  it('says "just now" under a minute, only when asked to', () => {
    const asOf = '2026-09-27T12:00:00Z';
    expect(sentAgo('en', asOf, asOf, 'just now')).toBe('just now');
    expect(sentAgo('en', asOf, asOf)).toBe('this minute');
    expect(sentAgo('en', '2026-09-27T11:35:00Z', asOf, 'just now')).toContain('25 min');
  });
});
