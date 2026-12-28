import * as stylex from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { dateTimeLabel } from '../home/home-format';
import type { MatchListData } from './load-matches';
import { matchSeats, seatLabel } from './match-card-model';
import { zonesOf } from './MatchDays';
import { matchListStyles as s } from './match-list.styles';
import type { MatchesSearch } from './matches-search';

/** Nothing on Available (frame kYI9H): why, what to do, and matches a wider choice would find. */
export function AvailableEmpty({
  list,
  level,
  onChoose
}: {
  list: Pick<MatchListData, 'filters' | 'suggestions'>;
  level: number | null | undefined;
  /** `replace` keeps a filter change out of the history. */
  onChoose: (next: MatchesSearch, replace?: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const { my_level: myLevel, today, event_type: type, community_id } = list.filters;
  const filtered = myLevel || today || type !== null;
  const title = !filtered
    ? t('matches.empty.available')
    : today && type === null
      ? t('matches.empty.filtered.today')
      : type !== null && !today
        ? t(`matches.empty.filtered.${type}`)
        : t('matches.empty.filtered.other');
  const levelText =
    typeof level === 'number'
      ? new Intl.NumberFormat(i18n.language, {
          minimumFractionDigits: 1,
          maximumFractionDigits: 2
        }).format(level)
      : null;
  const body = !filtered
    ? t('matches.emptyHint.available')
    : myLevel && levelText
      ? t(today ? 'matches.empty.filtered.levelToday' : 'matches.empty.filtered.level', {
          level: levelText
        })
      : t(today ? 'matches.empty.filtered.bodyToday' : 'matches.empty.filtered.body');
  const create = (
    <ButtonLink key="create" to="/matches/create" size="md">
      {t('matches.create')}
    </ButtonLink>
  );
  const other = filtered ? (
    <Button
      key="clear"
      variant="secondary"
      size="md"
      onClick={() => onChoose(community_id ? { community: community_id } : {})}
    >
      {t('matches.empty.clear')}
    </Button>
  ) : (
    community_id && (
      <Button key="all" variant="secondary" size="md" onClick={() => onChoose({}, false)}>
        {t('matches.allCommunities')}
      </Button>
    )
  );
  const { suggestions } = list;
  const showZone = zonesOf(suggestions);
  return (
    <>
      <EmptyState
        icon="calendar-search"
        title={title}
        body={body}
        actions={other ? [other, create] : create}
      />
      {filtered && suggestions.length > 0 && (
        <section aria-labelledby="matches-suggestions" {...stylex.props(s.group)}>
          <SectionHeader
            level={2}
            id="matches-suggestions"
            title={t(myLevel ? 'matches.suggestions.level' : 'matches.suggestions.comingUp')}
          />
          <ListCard>
            {suggestions.map((event) => {
              const seats = matchSeats(event);
              return (
                <ListRow
                  key={event.event_id}
                  icon="calendar-plus"
                  tone="green"
                  title={event.venue_name}
                  meta={[
                    dateTimeLabel(event.starts_at, i18n.language, event.timezone, showZone),
                    seats && seatLabel(t, seats)
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  render={<Link to="/matches/$eventId" params={{ eventId: event.event_id }} />}
                />
              );
            })}
          </ListCard>
        </section>
      )}
    </>
  );
}
