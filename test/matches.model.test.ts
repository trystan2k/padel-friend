import { describe, expect, it } from 'vitest';
import {
  fillingGroup,
  getMatchBadge,
  getMatchParticipation,
  matchCallerBadge,
  matchEventCounts,
  seatSummary,
  waitingFor,
  type MatchEventCountInput
} from '../src/features/matches/match-model';

describe('match participation model', () => {
  it('counts quartets, reserves, and next capacity', () => {
    expect(getMatchParticipation(1)).toEqual({ playing: 0, reserve: 1, groups: 0, moreNeeded: 3 });
    expect(getMatchParticipation(4)).toEqual({ playing: 4, reserve: 0, groups: 1, moreNeeded: 4 });
    expect(getMatchParticipation(6)).toEqual({ playing: 4, reserve: 2, groups: 1, moreNeeded: 2 });
  });
  it('gives accepted status precedence over invitations', () => {
    expect(getMatchBadge({ creator: false, accepted: true, invited: true })).toBe('accepted');
    expect(getMatchBadge({ creator: false, accepted: false, invited: true })).toBe('invited');
  });
});

describe('filling group', () => {
  const counts = (registrations: number) => ({
    playing: Math.floor(registrations / 4) * 4,
    reserve: registrations % 4,
    accepted: registrations
  });
  const maximums = [null, 4, 7, 8, 10, 11, 15] as const;
  const full = null;

  // Places left per maximum, in the order above; null when no group is filling.
  it.each([
    [0, [4, 4, 4, 4, 4, 4, 4]],
    [1, [3, 3, 3, 3, 3, 3, 3]],
    [3, [1, 1, 1, 1, 1, 1, 1]],
    [4, [4, full, full, 4, 4, 4, 4]],
    [5, [3, full, full, 3, 3, 3, 3]],
    [8, [4, full, full, full, full, full, 4]],
    [11, [1, full, full, full, full, full, 1]]
  ])('counts the places left with %i registrations', (registrations, expected) => {
    expect(
      maximums.map(
        (maximum) =>
          fillingGroup({ ...counts(registrations), maximum, registrationOpen: true })?.placesLeft ??
          null
      )
    ).toEqual(expected);
  });

  it('names the group and its taken places', () => {
    expect(fillingGroup({ ...counts(11), maximum: null, registrationOpen: true })).toEqual({
      group: 3,
      taken: 3,
      placesLeft: 1
    });
  });

  it('has no filling group once registration is closed', () => {
    for (const registrations of [0, 1, 5])
      expect(
        fillingGroup({ ...counts(registrations), maximum: null, registrationOpen: false })
      ).toBeNull();
  });
});

describe('waiting for', () => {
  it.each([
    [null, [4, 8, 12], []],
    [4, [0], [4]],
    [7, [0], [4]],
    [8, [0, 4], [8]],
    [10, [0, 4], [8]],
    [11, [0, 4], [8]],
    [15, [0, 4, 8], [12]]
  ])('tells a group from a queue with a maximum of %s', (maximum, group, queue) => {
    for (const playing of group) expect(waitingFor({ playing, maximum })).toBe('group');
    for (const playing of queue) expect(waitingFor({ playing, maximum })).toBe('queue');
  });
});

describe('match caller badge', () => {
  it('accepts every enumerated badge including the cutoff reserve_not_playing value', () => {
    for (const badge of ['creator', 'playing', 'reserve', 'reserve_not_playing', 'invited'])
      expect(matchCallerBadge(badge)).toBe(badge);
  });
  it('degrades malformed caller badges to null instead of a bogus translation key', () => {
    const malformed: unknown[] = [
      null,
      undefined,
      '',
      'garbage',
      'RESERVE',
      'reserve_not_playing ',
      'accepted',
      5,
      true,
      {},
      ['reserve']
    ];
    for (const value of malformed) {
      expect(() => matchCallerBadge(value)).not.toThrow();
      expect(matchCallerBadge(value)).toBeNull();
    }
  });
});

describe('match event counts', () => {
  const base: MatchEventCountInput = {};
  it('keeps reserve_not_playing out of the ordinary reserve figure when explicit counts are present', () => {
    // N=6 past the cutoff with one flipped reserve: a pre-cutoff quartet
    // derivation would report 2 reserves; the explicit counts must win.
    const counts = matchEventCounts({
      ...base,
      accepted_count: 6,
      playing_count: 4,
      reserve_count: 1,
      reserve_not_playing_count: 1,
      group_count: 1,
      more_needed: 2
    });
    expect(counts).toEqual({
      accepted: 6,
      playing: 4,
      reserve: 1,
      reserveNotPlaying: 1,
      groups: 1,
      moreNeeded: 2
    });
  });
  it('treats a missing reserve_not_playing_count as zero so pre-cutoff payloads stay valid', () => {
    const counts = matchEventCounts({
      ...base,
      accepted_count: 5,
      playing_count: 4,
      reserve_count: 1,
      group_count: 1,
      more_needed: 3
    });
    expect(counts).toMatchObject({ reserve: 1, reserveNotPlaying: 0 });
  });
  it('degrades a malformed reserve_not_playing_count safely to zero while keeping the explicit counts', () => {
    const withRawCount = (raw: number): MatchEventCountInput => ({
      ...base,
      accepted_count: 6,
      playing_count: 4,
      reserve_count: 1,
      reserve_not_playing_count: raw,
      group_count: 1,
      more_needed: 2
    });
    // Malformed numeric values (non-integer, negative, unsafe) degrade to 0
    // while every explicit count is preserved; non-numeric garbage is refused
    // at the parser boundary covered in matches.registration.functions.
    for (const malformed of [1.5, -3, Number.NaN]) {
      const counts = matchEventCounts(withRawCount(malformed));
      expect(counts.reserveNotPlaying, `malformed ${String(malformed)} degrades to 0`).toBe(0);
      expect(counts).toMatchObject({
        accepted: 6,
        playing: 4,
        reserve: 1,
        groups: 1,
        moreNeeded: 2
      });
    }
  });
  it('falls back to quartet derivation when the explicit counts are absent or malformed', () => {
    const derived = matchEventCounts({ ...base, accepted_count: 7 });
    expect(derived).toEqual({
      accepted: 7,
      playing: 4,
      reserve: 3,
      reserveNotPlaying: 0,
      groups: 1,
      moreNeeded: 1
    });
    const partial = matchEventCounts({
      ...base,
      accepted_count: 7,
      playing_count: 'four',
      reserve_not_playing_count: 2
    });
    expect(partial).toEqual({
      accepted: 7,
      playing: 4,
      reserve: 3,
      reserveNotPlaying: 2,
      groups: 1,
      moreNeeded: 1
    });
  });
});

describe('seat summary', () => {
  const input = (
    registrations: number,
    maximum: number | null,
    over: Partial<Parameters<typeof seatSummary>[0]> = {}
  ) => ({
    cancelled: false,
    playing: Math.floor(registrations / 4) * 4,
    reserve: registrations % 4,
    accepted: registrations,
    maximum,
    registrationOpen: maximum === null || registrations < maximum,
    participation: null,
    ...over
  });
  const open = (taken: number, kind: 'places_left' | 'more_to_play') => ({
    taken,
    you: false,
    label: { kind, count: 4 - taken }
  });
  const full = { taken: 4, you: false, label: { kind: 'full' } };
  const reserveOpen = { taken: 4, you: false, label: { kind: 'reserve_open' } };

  // One column per maximum: none, 4, 7, 8, 10, 11 and 15. A maximum already exceeded reads "full".
  const maximums = [null, 4, 7, 8, 10, 11, 15] as const;
  const more = (taken: number) => open(taken, 'more_to_play');
  const left = (taken: number) => open(taken, 'places_left');
  it.each([
    [0, [more(0), left(0), left(0), more(0), more(0), more(0), more(0)]],
    [1, [more(1), left(1), left(1), more(1), more(1), more(1), more(1)]],
    [3, [more(3), left(3), left(3), more(3), more(3), more(3), more(3)]],
    [4, [more(0), full, reserveOpen, left(0), left(0), left(0), more(0)]],
    [5, [more(1), full, reserveOpen, left(1), left(1), left(1), more(1)]],
    [8, [more(0), full, full, full, reserveOpen, reserveOpen, left(0)]],
    [11, [more(3), full, full, full, full, full, left(3)]]
  ])('draws %i registrations for every maximum', (registrations, expected) => {
    expect(maximums.map((maximum) => seatSummary(input(registrations, maximum)))).toEqual(expected);
  });

  it('draws no court for a cancelled match, a closed one without a group or a maximum under four', () => {
    expect(seatSummary(input(0, null, { cancelled: true }))).toBeNull();
    expect(seatSummary(input(3, null, { registrationOpen: false }))).toBeNull();
    expect(seatSummary(input(1, 3))).toBeNull();
  });
  it('keeps a closed match with a complete group playing', () => {
    expect(seatSummary(input(6, null, { registrationOpen: false }))).toEqual({
      taken: 4,
      you: false,
      label: { kind: 'playing' }
    });
  });
  it('puts a playing caller on a full court, ahead of every other case but cancelled', () => {
    expect(seatSummary(input(8, 8, { participation: 'playing' }))).toEqual({
      taken: 4,
      you: true,
      label: { kind: 'playing' }
    });
    expect(seatSummary(input(8, 8, { participation: 'playing', cancelled: true }))).toBeNull();
  });
  it('seats a reserve in the group that can still fill, but not in a reserve queue', () => {
    expect(seatSummary(input(7, 8, { participation: 'reserve' }))).toEqual({
      taken: 3,
      you: true,
      label: { kind: 'more_to_play', count: 1 }
    });
    expect(seatSummary(input(6, 7, { participation: 'reserve' }))).toEqual(reserveOpen);
    expect(seatSummary(input(7, 7, { participation: 'reserve' }))).toEqual(full);
  });
  it('does not draw reconfirming or not-playing players', () => {
    // Six accepted, two of whom must reconfirm: one group and nobody drawn in the next.
    expect(seatSummary(input(4, 8, { accepted: 6 }))).toEqual(open(0, 'more_to_play'));
    // The reconfirming players hold the places, so a newcomer would be ninth of eight.
    expect(seatSummary(input(4, 11, { accepted: 8 }))).toEqual(reserveOpen);
    // Nobody is drawn, and the only group that fits is held.
    expect(seatSummary(input(3, 7, { accepted: 5 }))).toEqual(reserveOpen);
    // "2 places left" would stand next to three rings.
    expect(seatSummary(input(5, 8, { accepted: 6 }))).toEqual(open(1, 'more_to_play'));
    for (const participation of ['reconfirmation_required', 'reserve_not_playing'] as const)
      expect(seatSummary(input(5, 8, { participation }))).toEqual(left(1));
  });
  it('never labels a count that disagrees with the seats drawn', () => {
    const summaries = Array.from({ length: 17 }, (_, registrations) => registrations)
      .flatMap((registrations) =>
        maximums.flatMap((maximum) =>
          ([null, 'playing', 'reserve'] as const).flatMap((participation) =>
            [true, false].map((registrationOpen) =>
              seatSummary(input(registrations, maximum, { participation, registrationOpen }))
            )
          )
        )
      )
      .filter((summary) => summary !== null);
    expect(summaries.length).toBeGreaterThan(0);
    expect(
      summaries.filter(({ taken, label }) =>
        'count' in label ? label.count !== 4 - taken : taken !== 4
      )
    ).toEqual([]);
  });
});
