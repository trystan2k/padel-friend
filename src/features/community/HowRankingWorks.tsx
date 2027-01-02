import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../../components/ui/BottomSheet/BottomSheet';
import { Button } from '../../components/ui/Button/Button';
import { FactList } from '../../components/ui/FactList/FactList';

/** Frame SHsUD: what orders the ranking and what its marks mean. */
export function HowRankingWorks({
  open,
  onOpenChange,
  total,
  returnFocus
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Ranked members of the community. */
  total: number;
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('communitySurface.ranking.how.title')}
      description={t('communitySurface.ranking.how.description', { count: total })}
      returnFocus={returnFocus}
      actions={
        <Button onClick={() => onOpenChange(false)}>
          {t('communitySurface.ranking.how.done')}
        </Button>
      }
    >
      <FactList
        facts={(
          [
            ['level', 'gauge', 'green'],
            ['arrows', 'arrow-up-down', 'neutral'],
            ['provisional', 'hourglass', 'neutral'],
            ['leagues', 'trophy', 'neutral']
          ] as const
        ).map(([key, icon, tone]) => ({
          key,
          icon,
          tone,
          title: t(`communitySurface.ranking.how.${key}Title`),
          meta: t(`communitySurface.ranking.how.${key}Body`)
        }))}
      />
    </BottomSheet>
  );
}
