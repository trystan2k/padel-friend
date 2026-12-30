/** @vitest-environment jsdom */
import { renderHook } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  closingDay,
  endTime,
  matchDay,
  otherZoneName,
  startedDay
} from '../src/features/matches/match-detail-format';
import { usePlayerZone } from '../src/features/matches/use-player-zone';

const ZONE = 'Europe/Madrid';
// Friday 27 Sep 2030, 10:00 in Madrid.
const AS_OF = '2030-09-27T08:00:00.000Z';

describe('match detail dates', () => {
  it.each([
    ['en', 'Tomorrow, Sat, Sep 28', 'Today, Fri, Sep 27', 'Sat, Oct 5'],
    ['es', 'Mañana, sáb, 28 sept', 'Hoy, vie, 27 sept', 'sáb, 5 oct'],
    ['pt-BR', 'Amanhã, sáb., 28 de set.', 'Hoje, sex., 27 de set.', 'sáb., 5 de out.']
  ])('names the day in %s', (locale, tomorrow, today, later) => {
    expect(matchDay(AS_OF, '2030-09-28T07:00:00.000Z', locale, ZONE)).toBe(tomorrow);
    expect(matchDay(AS_OF, '2030-09-27T18:00:00.000Z', locale, ZONE)).toBe(today);
    expect(matchDay(AS_OF, '2030-10-05T07:00:00.000Z', locale, ZONE)).toBe(later);
  });

  it("counts days on the match's calendar, not the reader's or UTC", () => {
    // 23:30 UTC on the 27th is already the 28th in Madrid, and still the 27th in Lima.
    const start = '2030-09-27T23:30:00.000Z';
    expect(matchDay(AS_OF, start, 'en', ZONE)).toBe('Tomorrow, Sat, Sep 28');
    expect(matchDay(AS_OF, start, 'en', 'America/Lima')).toBe('Today, Fri, Sep 27');
  });

  it('tells a match started today from an older one', () => {
    expect(startedDay(AS_OF, '2030-09-27T06:00:00.000Z', 'en', ZONE)).toBeNull();
    expect(startedDay(AS_OF, '2030-09-26T06:00:00.000Z', 'en', ZONE)).toBe('Thu, Sep 26');
  });

  it('ends after the duration, across a daylight saving change', () => {
    // Madrid leaves summer time at 03:00 on 27 Oct 2030: 02:30 plus an hour is 02:30 again.
    expect(endTime('2030-10-27T00:30:00.000Z', 60, 'en', ZONE)).toBe('2:30 AM');
    expect(endTime('2030-09-28T08:30:00.000Z', 90, 'es', ZONE)).toBe('12:00');
    expect(endTime('2030-09-28T08:30:00.000Z', null, 'en', ZONE)).toBeNull();
  });

  it.each([
    ['2030-09-27T15:00:00.000Z', { day: 'today', time: '5:00 PM' }],
    ['2030-09-27T16:00:00.000Z', { day: 'tonight', time: '6:00 PM' }],
    ['2030-09-28T10:00:00.000Z', { day: 'tomorrow', time: '12:00 PM' }],
    ['2030-10-02T10:00:00.000Z', { day: 'date', date: 'Wed', time: '12:00 PM' }],
    ['2030-10-05T10:00:00.000Z', { day: 'date', date: 'Oct 5', time: '12:00 PM' }]
  ])('names the closing day of %s', (cutoff, expected) => {
    expect(closingDay(AS_OF, cutoff, 'en', ZONE)).toEqual(expected);
  });

  it("names the match's zone only to a player in another one", () => {
    expect(otherZoneName(AS_OF, 'en', ZONE, null)).toBeNull();
    expect(otherZoneName(AS_OF, 'en', ZONE, ZONE)).toBeNull();
    expect(otherZoneName(AS_OF, 'en', ZONE, 'America/Lima')).toBe('GMT+2');
  });

  it("knows the player's zone only in the browser", () => {
    function Probe() {
      return <p>{usePlayerZone() ?? 'unknown'}</p>;
    }
    expect(renderToString(<Probe />)).toBe('<p>unknown</p>');
    expect(renderHook(usePlayerZone).result.current).toBe(
      Intl.DateTimeFormat().resolvedOptions().timeZone
    );
  });
});
