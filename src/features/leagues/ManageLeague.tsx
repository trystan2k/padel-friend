import { Button as BaseButton } from '@base-ui/react/button';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../../components/ui/BottomSheet/BottomSheet';
import { Button } from '../../components/ui/Button/Button';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import type { LeagueDto } from './league-contracts';

/** What the viewer may do with this League today. A closed League offers nothing. */
export function leagueActions(league: LeagueDto) {
  const { can_manage: manages, status } = league;
  const edit = manages && status !== 'closed';
  const activate =
    manages && status === 'upcoming' && (league.blocked_reason !== null || league.activation_due);
  const end = manages && status === 'active' && league.end_mode === 'manual';
  return { edit, activate, end, any: edit || activate || end };
}

/** Frames VVxx4 and GUYoQ: the actions of "Manage". */
export function ManageLeague({
  league,
  open,
  busy,
  onClose,
  onEdit,
  onActivate,
  onEnd,
  returnFocus,
  fallbackFocus
}: {
  league: LeagueDto;
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onEdit: () => void;
  onActivate: () => void;
  onEnd: () => void;
  returnFocus: RefObject<HTMLElement | null>;
  fallbackFocus: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const actions = leagueActions(league);
  return (
    <BottomSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={t('leagues.detail.manageTitle')}
      description={t('leagues.detail.manageContext', {
        name: league.name,
        status: t(`leagues.status.${league.status}`)
      })}
      busy={busy}
      returnFocus={returnFocus}
      fallbackFocus={fallbackFocus}
      actions={
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          {t('leagues.detail.closeSheet')}
        </Button>
      }
    >
      <ListCard>
        {actions.edit && (
          <ListRow
            key="edit"
            icon="pencil"
            title={t('leagues.detail.edit')}
            meta={t(
              league.status === 'active'
                ? 'leagues.detail.editMeta'
                : 'leagues.detail.editMetaDates'
            )}
            render={<BaseButton disabled={busy} onClick={onEdit} />}
          />
        )}
        {actions.activate && (
          <ListRow
            key="activate"
            icon="play"
            tone="green"
            chevron={false}
            title={t('leagues.detail.activate')}
            meta={
              league.blocked_reason === 'active_league_exists'
                ? t('leagues.detail.activateHint')
                : undefined
            }
            render={<BaseButton disabled={busy} onClick={onActivate} />}
          />
        )}
        {actions.end && (
          <ListRow
            key="end"
            icon="flag"
            tone="red"
            title={t('leagues.detail.close')}
            meta={t('leagues.detail.closeMeta')}
            render={<BaseButton disabled={busy} onClick={onEnd} />}
          />
        )}
      </ListCard>
    </BottomSheet>
  );
}
