import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { SwitchRow } from '../../components/ui/SwitchRow/SwitchRow';
import { isOffline, isTransportFailure } from '../../lib/connectivity';
import { inboxStyles } from './community-inbox.styles';
import {
  getMyInviteeDiscoverability,
  setMyInviteeDiscoverability
} from './community-invitee.functions';

/** Whether admins of private communities can find this player, on Me. */
export function InvitationDiscoverability() {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    void getMyInviteeDiscoverability()
      .then(({ enabled: value }) => setEnabled(value))
      .catch(() => setError('discoverabilityError'))
      .finally(() => setLoading(false));
  }, []);
  async function change(value: boolean) {
    setSaved(false);
    setError('');
    if (isOffline()) {
      setError('discoverabilityOffline');
      return;
    }
    setSaving(true);
    try {
      const result = await setMyInviteeDiscoverability({ data: { enabled: value } });
      setEnabled(result.enabled);
      setSaved(true);
    } catch (cause) {
      setSaved(false);
      if (isTransportFailure(cause)) {
        // The write may have committed: show the stored preference instead of the optimistic one.
        setError('discoverabilityUnconfirmed');
        await getMyInviteeDiscoverability()
          .then(({ enabled: stored }) => setEnabled(stored))
          .catch(() => undefined);
      } else setError('discoverabilityError');
    } finally {
      setSaving(false);
    }
  }
  return (
    <div {...stylex.props(inboxStyles.section)}>
      <ListCard render={<div />}>
        <SwitchRow
          key="discoverable"
          title={t('communityInvites.discoverableLabel')}
          meta={t('communityInvites.discoverableHelp')}
          checked={enabled}
          disabled={loading}
          saving={saving}
          onCheckedChange={(value) => void change(value)}
        />
      </ListCard>
      {error && (
        <p role="alert" {...stylex.props(inboxStyles.notice)}>
          {t(`communityInvites.${error}`)}
        </p>
      )}
      {saved && (
        <p aria-live="polite" {...stylex.props(inboxStyles.notice)}>
          {t('communityInvites.discoverabilitySaved')}
        </p>
      )}
    </div>
  );
}
