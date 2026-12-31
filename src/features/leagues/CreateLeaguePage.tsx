import * as stylex from '@stylexjs/stylex';
import { useNavigate } from '@tanstack/react-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { Card } from '../../components/ui/Card/Card';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type { LeagueListResult } from './league-contracts';
import { useHoldPageReread } from '../../lib/page-reread';
import { isOffline } from '../../lib/connectivity';
import { leagueErrorCode } from './league-errors';
import { defaultLeagueFormValues, type LeagueFormInput } from './league-form';
import { createLeague } from './league.functions';
import { LeagueForm } from './LeagueForm';
import { styles } from './league.styles';

export function CreateLeaguePage({ data, today }: { data: LeagueListResult; today: string }) {
  const { t } = useTranslation();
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
        xstyle={styles.barFrame}
        title={t('leagues.form.title')}
        back={{
          to: '/community/$communityId/leagues',
          params: { communityId: community.id },
          label: t('leagues.back')
        }}
      />
      <p {...stylex.props(styles.context, styles.contextCenter)}>
        {t('leagues.communityContext', { community: community.name })}
      </p>
      {community.can_create ? (
        <>
          {active && (
            <Card role="note" xstyle={styles.card}>
              <div {...stylex.props(styles.conflictHeader)}>
                <span aria-hidden="true" {...stylex.props(styles.conflictGlyph)}>
                  !
                </span>
                <div {...stylex.props(styles.formerCopy)}>
                  <p {...stylex.props(styles.strongText)}>
                    {t('leagues.form.conflict.title', { name: active.name })}
                  </p>
                  <p {...stylex.props(styles.muted)}>
                    {t('leagues.form.conflict.body', { name: active.name })}
                  </p>
                </div>
              </div>
              <ButtonLink
                to="/community/$communityId/leagues/$leagueId"
                params={{ communityId: community.id, leagueId: active.id }}
                variant="secondary"
                size="md"
              >
                {t('leagues.form.conflict.review', { name: active.name })}
              </ButtonLink>
            </Card>
          )}
          <LeagueForm
            initialValues={defaultLeagueFormValues(today)}
            today={today}
            submitLabel={t('leagues.form.submit')}
            submittingLabel={t('leagues.form.submitting')}
            onSubmit={submit}
          />
          <p {...stylex.props(styles.guidance)}>{t('leagues.form.guidance')}</p>
        </>
      ) : (
        <p role="alert" {...stylex.props(styles.guidance)}>
          {t('leagues.list.creationDisabled')}
        </p>
      )}
    </main>
  );
}
