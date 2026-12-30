import * as stylex from '@stylexjs/stylex';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Fact } from '../../components/ui/FactList/FactList';
import { Notice } from '../../components/ui/Notice/Notice';
import { TopBar, TopBarAction } from '../../components/ui/TopBar/TopBar';
import { shareLink } from '../../lib/share-link';
import { resultScreenStyles as screen } from './match-result-screen.styles';
import type { ResultConfirmationSource } from './match-result-model';

export type SharePlatform = Parameters<typeof shareLink>[1];

/** The top bar and share action every match report has, whatever became of its result. */
export function ReportScreen({
  eventId,
  groupId,
  sharePlatform,
  children
}: {
  eventId: string;
  groupId: string;
  sharePlatform?: SharePlatform;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [shared, setShared] = useState<'copied' | 'failed' | null>(null);

  // The address and a title only: the link can reach people outside the community.
  async function share() {
    setShared(null);
    try {
      const outcome = await shareLink(
        new URL(`/matches/${eventId}/groups/${groupId}`, window.location.origin).toString(),
        sharePlatform ?? window.navigator,
        t('statistics.detail.report.title')
      );
      if (outcome === 'copied') setShared('copied');
    } catch {
      setShared('failed');
    }
  }

  return (
    <main data-route-chrome="navigation" {...stylex.props(screen.page)}>
      <TopBar
        titleAs="p"
        title={t('statistics.detail.report.title')}
        back={{
          to: '/matches/$eventId',
          params: { eventId },
          label: t('statistics.detail.back')
        }}
        trailing={
          <TopBarAction onClick={() => void share()}>
            {t('statistics.detail.report.share')}
          </TopBarAction>
        }
      />
      <div {...stylex.props(screen.content)}>
        {shared && (
          <Notice tone={shared === 'copied' ? 'success' : 'error'} render={<output />}>
            {t(`statistics.detail.report.${shared === 'copied' ? 'linkCopied' : 'shareFailed'}`)}
          </Notice>
        )}
        {children}
      </div>
    </main>
  );
}

/** How a result came to be confirmed, as the first row of "About this result". */
export function useConfirmationFact() {
  const { t } = useTranslation();
  return ({
    source,
    approver,
    callerId,
    moment
  }: {
    source: ResultConfirmationSource;
    approver: { user_id: string | null; display_name: string | null } | null;
    callerId: string | null;
    /** Already formatted. */
    moment: string;
  }): Fact => ({
    key: 'confirmation',
    icon: 'check',
    tone: 'green',
    title:
      source === 'AUTO_48H'
        ? t('statistics.detail.report.confirmedItself')
        : source === 'ADMIN_OVERRIDE'
          ? t('statistics.detail.report.adminConfirmed')
          : approver && approver.user_id === callerId
            ? t('matches.results.approved.youApproved')
            : t('statistics.detail.report.approvedBy', {
                name: approver?.display_name ?? t('matches.results.unknownPlayer')
              }),
    meta: moment
  });
}
