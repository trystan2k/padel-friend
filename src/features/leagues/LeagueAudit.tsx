import * as stylex from '@stylexjs/stylex';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Disclosure } from '../../components/ui/Disclosure/Disclosure';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { Notice } from '../../components/ui/Notice/Notice';
import type { LeagueDto } from './league-contracts';
import { useShortInstant } from './league-hero-text';
import type {
  LeagueFinalStandings,
  LeagueStandingsAuditResult
} from './league-standings-contracts';
import { getLeagueStandingsAudit } from './league.functions';
import { styles } from './league-page.styles';
import { useRetriedRead } from './use-retried-read';

/** Frames JK9XU, Cpzbx and G6xi3: the lifecycle trail of owners and Admins, closed until asked. */
export function LeagueAudit({
  league,
  standings,
  audit: loaded,
  failed,
  asOf
}: {
  league: LeagueDto;
  standings: LeagueFinalStandings;
  /** Owner/Admin only; null for everyone else or when the read failed. */
  audit: LeagueStandingsAuditResult | null;
  /** The owner/Admin read failed: retryable, as opposed to a viewer who may not see it. */
  failed: boolean;
  asOf: string;
}) {
  const { t } = useTranslation();
  const instant = useShortInstant();
  const list = useRef<HTMLDivElement>(null);
  const recovered = useRetriedRead(
    [league.id, standings, loaded, failed],
    () => getLeagueStandingsAudit({ data: { league_id: league.id } }),
    () => list
  );
  const audit = loaded ?? recovered.value;
  if (audit ? audit.events.length === 0 : !failed) return null;

  return (
    <Disclosure title={t('leagues.history.auditTitle')}>
      {audit ? (
        <div ref={list} tabIndex={-1} {...stylex.props(styles.focusable)}>
          <ListCard aria-label={t('leagues.history.auditTitle')}>
            {audit.events.map((event, index) => {
              const version = event.details.standings_version;
              // Only owner/Admin can close; a human-caused revision is a member's confirmation.
              const reason = event.system_reason
                ? t(`leagues.history.audit.reason.${event.system_reason}`, { defaultValue: '' })
                : t(
                    event.action === 'closed'
                      ? 'leagues.history.audit.byManager'
                      : 'leagues.history.audit.byMember'
                  );
              return (
                <ListRow
                  key={`${event.occurred_at}-${index}`}
                  isStatic
                  icon={event.action === 'closed' ? 'flag' : 'history'}
                  title={t(`leagues.history.audit.${event.action}`)}
                  meta={[
                    instant(event.occurred_at, league.timezone, asOf),
                    reason,
                    typeof version === 'number'
                      ? t('leagues.history.audit.version', { version })
                      : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                />
              );
            })}
          </ListCard>
        </div>
      ) : (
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
          {t('leagues.history.auditUnavailable')}
        </Notice>
      )}
    </Disclosure>
  );
}
