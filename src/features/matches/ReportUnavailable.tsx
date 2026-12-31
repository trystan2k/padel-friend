import * as stylex from '@stylexjs/stylex';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { resultScreenStyles as screen } from './match-result-screen.styles';

/** A report the viewer cannot open, on a match they can see. It says no more than that. */
export function ReportUnavailable({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const to = { to: '/matches/$eventId', params: { eventId } } as const;
  return (
    <main data-route-chrome="navigation" {...stylex.props(screen.page)}>
      <TopBar
        titleAs="p"
        title={t('statistics.detail.report.title')}
        back={{ ...to, label: t('statistics.detail.back') }}
      />
      <div {...stylex.props(screen.content)}>
        <EmptyState
          icon="circle-slash"
          tone="neutral"
          headingLevel={1}
          title={t('statistics.detail.report.unavailable')}
          body={t('statistics.detail.report.unavailableBody')}
          actions={
            <ButtonLink size="md" {...to}>
              {t('statistics.detail.back')}
            </ButtonLink>
          }
        />
      </div>
    </main>
  );
}
