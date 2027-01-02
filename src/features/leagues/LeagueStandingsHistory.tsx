import { Button as BaseButton } from '@base-ui/react/button';
import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../../components/ui/BottomSheet/BottomSheet';
import { Button } from '../../components/ui/Button/Button';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { Notice } from '../../components/ui/Notice/Notice';
import { OptionCard } from '../../components/ui/OptionCard/OptionCard';
import type { LeagueDto, LeagueViewerContext } from './league-contracts';
import { useShortDay } from './league-hero-text';
import type {
  LeagueFinalStandings,
  LeagueStandingsVersionSummary,
  LeagueStandingsVersionsResult
} from './league-standings-contracts';
import { listLeagueStandingsVersions } from './league.functions';
import { styles } from './league-page.styles';
import { useRetriedRead } from './use-retried-read';

type Version = Pick<LeagueStandingsVersionSummary, 'standings_version' | 'cause' | 'generated_at'> &
  Partial<Pick<LeagueStandingsVersionSummary, 'basis' | 'confirmation'>>;

/**
 * Frames xbIxj and zy3BE: one row about the table on screen, opening every published version of a
 * closed League.
 */
export function LeagueStandingsHistory({
  league,
  standings,
  versions: loaded,
  ownPositions,
  asOf,
  onSelect,
  headingRef
}: {
  league: LeagueDto;
  standings: LeagueFinalStandings;
  /** Null when the history reader was unavailable; the shown version stays usable. */
  versions: LeagueStandingsVersionsResult | null;
  /** The viewer's place on each version; empty when unread or they have none. */
  ownPositions: LeagueViewerContext['own_positions'];
  asOf: string;
  /** `null` selects the latest version. */
  onSelect: (version: number | null) => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const { t } = useTranslation();
  const dayOf = useShortDay();
  const day = (iso: string) => dayOf(iso, league.timezone, asOf);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(standings.standings_version);
  // Continuation pages belong to the first page they continue; a reloaded history starts over.
  const [more, setMore] = useState<{
    base: LeagueStandingsVersionsResult;
    items: LeagueStandingsVersionSummary[];
    next: number | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const row = useRef<HTMLButtonElement>(null);
  const completion = useRef<HTMLOutputElement>(null);
  const recovered = useRetriedRead(
    [league.id, standings, loaded],
    () => listLeagueStandingsVersions({ data: { league_id: league.id, before_version: null } }),
    // With a single version there is no row to go to.
    () => (row.current ? row : headingRef)
  );
  const versions = loaded ?? recovered.value;
  const continued = versions && more?.base === versions ? more : null;
  // The completion belongs to the first page it continues; a replaced base page starts over.
  const loadedAll = continued !== null && continued.next === null;
  // The "load earlier" button unmounts with the last page: hand focus to the completion status.
  useEffect(() => {
    if (loadedAll) completion.current?.focus();
  }, [loadedAll]);

  const shown = standings.standings_version;
  const latest = standings.latest_standings_version;
  const items: Version[] = [...(versions?.versions ?? []), ...(continued?.items ?? [])];
  const summary = items.find((item) => item.standings_version === shown);
  // An older selection can lie beyond the pages read so far.
  if (!summary) items.push(standings);
  items.sort((a, b) => b.standings_version - a.standings_version);
  const next = continued ? continued.next : (versions?.next_before_version ?? null);

  const loadMore = async () => {
    if (!versions || next === null || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const page = await listLeagueStandingsVersions({
        data: { league_id: league.id, before_version: next }
      });
      setMore({
        base: versions,
        items: [...(continued?.items ?? []), ...page.versions],
        next: page.next_before_version
      });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const nameOf = (version: number) =>
    version === latest
      ? t('leagues.history.current')
      : version === 1
        ? t('leagues.history.first')
        : t('leagues.history.versionLabel', { version });
  /** "3 Aug · a result was corrected." */
  const causeOf = (item: Version) =>
    item.confirmation
      ? t('leagues.history.meta.latePlayed', { played: day(item.confirmation.played_at) })
      : t(`leagues.history.meta.${item.cause}`);
  const placeOn = (version: number) =>
    ownPositions.find((own) => own.standings_version === version)?.position;
  const optionMeta = (item: Version) => {
    const line = t('leagues.history.option', {
      date: day(item.generated_at),
      cause: causeOf(item)
    });
    const place = placeOn(item.standings_version);
    if (place === undefined) return line;
    const key = item.standings_version === latest ? 'youAre' : 'youWere';
    return `${line} ${t(`leagues.history.${key}`, { count: place, ordinal: true })}`;
  };

  /** The row about the table on screen: the first one, or what changed it. */
  const about = () => {
    const { cause, generated_at } = standings;
    const date = day(generated_at);
    if (shown === 1)
      return {
        title: t('leagues.history.first'),
        meta: `${date} · ${causeOf(summary ?? standings)}`
      };
    const result = cause === 'result_amendment' || cause === 'result_void';
    const title = t(
      `leagues.history.${result ? 'correctedOn' : cause === 'late_first_confirmation' ? 'updatedOn' : 'recalculatedOn'}`,
      { date }
    );
    const [before, now] = [placeOn(shown - 1), placeOn(shown)];
    if (before === undefined || now === undefined || before === now)
      return { title, meta: t(`leagues.history.cause.${cause}`) };
    const by = cause === 'result_amendment' || cause === 'late_first_confirmation';
    return {
      title,
      meta: t(`leagues.history.moved${now < before ? 'Up' : 'Down'}${by ? 'Result' : 'Table'}`, {
        count: now,
        ordinal: true
      })
    };
  };

  return (
    <>
      {versions === null ? (
        <Notice
          tone="warning"
          role="alert"
          actionAtEnd
          action={
            <Button
              variant="secondary"
              size="sm"
              busy={recovered.retrying}
              onClick={recovered.retry}
            >
              {t('leagues.history.retry')}
            </Button>
          }
        >
          {t('leagues.history.unavailable')}
        </Notice>
      ) : (
        latest > 1 && (
          <ListCard>
            <ListRow
              icon="history"
              tone="amber"
              {...about()}
              render={
                <BaseButton
                  ref={row}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setChoice(shown);
                    setOpen(true);
                  }}
                />
              }
            />
          </ListCard>
        )
      )}
      {summary?.basis === 'reconstructed' && (
        <p {...stylex.props(styles.rule)}>{t('leagues.history.backfilled')}</p>
      )}
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title={
          latest === 2
            ? t('leagues.history.sheetTitleTwo')
            : t('leagues.history.sheetTitle', { count: latest })
        }
        description={t('leagues.history.sheetBody')}
        returnFocus={row}
        fallbackFocus={headingRef}
        actions={
          <>
            <Button
              onClick={() => {
                setOpen(false);
                if (choice !== shown) onSelect(choice === latest ? null : choice);
              }}
            >
              {choice === latest
                ? t('leagues.history.showCurrent')
                : choice === 1
                  ? t('leagues.history.showFirst')
                  : t('leagues.history.showVersion', { version: choice })}
            </Button>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('leagues.history.close')}
            </Button>
          </>
        }
      >
        <RadioGroup
          aria-label={t('leagues.history.sheetTitle', { count: latest })}
          value={String(choice)}
          onValueChange={(value) => setChoice(Number(value))}
          {...stylex.props(styles.options)}
        >
          {items.map((item) => (
            <OptionCard
              key={item.standings_version}
              value={String(item.standings_version)}
              title={nameOf(item.standings_version)}
              meta={optionMeta(item)}
            />
          ))}
        </RadioGroup>
        {next !== null && (
          <Button variant="secondary" size="md" busy={loading} onClick={() => void loadMore()}>
            {t('leagues.history.loadMore')}
          </Button>
        )}
        {loadedAll && (
          <output ref={completion} tabIndex={-1} {...stylex.props(styles.rule)}>
            {t('leagues.history.allLoaded')}
          </output>
        )}
        {failed && (
          <p role="alert" {...stylex.props(styles.error)}>
            {t('leagues.history.unavailable')}
          </p>
        )}
      </BottomSheet>
    </>
  );
}
