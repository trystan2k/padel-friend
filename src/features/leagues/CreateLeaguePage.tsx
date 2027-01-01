import * as stylex from '@stylexjs/stylex';
import { Link, useNavigate } from '@tanstack/react-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { Notice } from '../../components/ui/Notice/Notice';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { isOffline } from '../../lib/connectivity';
import { useHoldPageReread } from '../../lib/page-reread';
import type { LeagueListResult } from './league-contracts';
import { leagueErrorCode } from './league-errors';
import { defaultLeagueFormValues, type LeagueFormInput } from './league-form';
import { styles } from './league-form.styles';
import { useSeasonDays } from './league-hero-text';
import { createLeague } from './league.functions';
import { LeagueForm } from './LeagueForm';

export function CreateLeaguePage({ data, today }: { data: LeagueListResult; today: string }) {
  const { t } = useTranslation();
  const daysOf = useSeasonDays();
  useHoldPageReread();
  const navigate = useNavigate();
  const { community, leagues } = data;
  const active = leagues.find((league) => league.status === 'active');
  // A retry of the same input replays the same request; edited input is a new request.
  const attempt = useRef<{ fingerprint: string; requestId: string } | null>(null);

  const submit = async (input: LeagueFormInput) => {
    if (isOffline()) return 'LEAGUE_OFFLINE';
    const fingerprint = JSON.stringify(input);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, requestId: crypto.randomUUID() };
    try {
      const created = await createLeague({
        data: { request_id: attempt.current.requestId, community_id: community.id, ...input }
      });
      await navigate({
        to: '/community/$communityId/leagues/$leagueId',
        params: { communityId: community.id, leagueId: created.id }
      });
      return null;
    } catch (error) {
      return leagueErrorCode(error);
    }
  };

  return (
    <main data-route-chrome="navigation" {...stylex.props(styles.page)}>
      <TopBar
        title={t('leagues.form.title')}
        back={{
          to: '/community/$communityId/leagues',
          params: { communityId: community.id },
          label: t('leagues.back')
        }}
      />
      {community.can_create ? (
        <LeagueForm
          initialValues={defaultLeagueFormValues(today)}
          today={today}
          submitLabel={t('leagues.form.submit')}
          submittingLabel={t('leagues.form.submitting')}
          onSubmit={submit}
          footer={
            <>
              <Notice tone="neutral">{t('leagues.form.notice')}</Notice>
              {active && (
                <ListCard>
                  <ListRow
                    icon="trophy"
                    tone="amber"
                    title={t('leagues.form.active.title', { name: active.name })}
                    meta={
                      active.end_date
                        ? t('leagues.form.active.until', {
                            date: daysOf(today, active.end_date)[0]
                          })
                        : t('leagues.form.active.untilEnded')
                    }
                    render={
                      <Link
                        to="/community/$communityId/leagues/$leagueId"
                        params={{ communityId: community.id, leagueId: active.id }}
                      />
                    }
                  />
                </ListCard>
              )}
            </>
          }
        />
      ) : (
        <Notice tone="warning" role="alert" xstyle={styles.notice}>
          {t('leagues.list.creationDisabled')}
        </Notice>
      )}
    </main>
  );
}
