import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@base-ui/react/dialog';
import { Button } from '../../components/ui/Button/Button';
import { Icon } from '../../components/ui/Icon/Icon';
import { SurfaceCard } from '../../components/ui/SurfaceCard/SurfaceCard';
import { TextField } from '../../components/ui/TextField/TextField';
import { isOffline, isTransportFailure } from '../../lib/connectivity';
import { issueInvitation } from './community-admin.functions';
import { searchCommunityInvitees } from './community-invitee.functions';
import { styles } from './community-admin.styles';

const inviteeStyles = stylex.create({
  option: {
    boxSizing: 'border-box',
    minHeight: 'calc(var(--space-40) + var(--space-12))',
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-12)',
    overflowWrap: 'anywhere'
  },
  search: { display: 'grid', gap: 'var(--space-12)' },
  card: { padding: 'var(--space-14)', gap: 'var(--space-12)' },
  actions: { display: 'grid', gap: 'var(--space-8)' },
  token: { display: 'block', overflowWrap: 'anywhere', marginBlock: 'var(--space-8)' }
});

type IssuedInvitation = {
  token: string;
  inviteeId: string;
  inviteeName: string;
};

export function InviteeSearch({ communityId }: { communityId: string }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<{ user_id: string; display_name: string }[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<IssuedInvitation | null>(null);
  const [copiedInvitation, setCopiedInvitation] = useState<IssuedInvitation | null>(null);
  const [loading, setLoading] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [error, setError] = useState(false);
  const [issueError, setIssueError] = useState<'offline' | 'unconfirmed' | null>(null);
  const [open, setOpen] = useState(false);
  const generation = useRef(0);
  const issuanceInFlight = useRef(false);
  const invitationRef = useRef<IssuedInvitation | null>(null);
  useEffect(() => {
    let stale = false;
    const current = ++generation.current;
    const timer =
      query.trim().length >= 3
        ? setTimeout(() => {
            setLoading(true);
            void searchCommunityInvitees({
              data: { community_id: communityId, query: query.trim() }
            })
              .then((result) => {
                // Search results are replaceable; stale responses must not replace newer results.
                if (!stale && generation.current === current) setRows(result);
              })
              .catch(() => {
                if (!stale && generation.current === current) setError(true);
              })
              .finally(() => {
                if (!stale && generation.current === current) setLoading(false);
              });
          }, 250)
        : undefined;
    return () => {
      stale = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [communityId, query]);
  async function invite() {
    if (!selected || issuanceInFlight.current) return;
    const inviteeId = selected;
    const inviteeName = rows.find((person) => person.user_id === inviteeId)?.display_name;
    if (!inviteeName) return;
    setIssueError(null);
    if (isOffline()) {
      setIssueError('offline');
      return;
    }
    // Issuance responses contain the only plaintext token; never discard a successful response as stale.
    issuanceInFlight.current = true;
    setIssuing(true);
    setError(false);
    setCopiedInvitation(null);
    try {
      const result = await issueInvitation({
        data: { community_id: communityId, invitee_user_id: inviteeId }
      });
      const issuedInvitation = { token: result.token, inviteeId, inviteeName };
      invitationRef.current = issuedInvitation;
      setInvitation(issuedInvitation);
    } catch (cause) {
      if (isTransportFailure(cause)) setIssueError('unconfirmed');
      else setError(true);
    } finally {
      issuanceInFlight.current = false;
      setIssuing(false);
    }
  }
  async function copyToken() {
    if (!invitation) return;
    const currentInvitation = invitation;
    try {
      await navigator.clipboard.writeText(currentInvitation.token);
      if (invitationRef.current === currentInvitation) setCopiedInvitation(currentInvitation);
    } catch {
      if (invitationRef.current === currentInvitation) setError(true);
    }
  }
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger render={<Button aria-label={t('communityInvites.invite')} />}>
        {t('communityInvites.invite')}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop {...stylex.props(styles.confirmBackdrop)} />
        <Dialog.Viewport {...stylex.props(styles.confirmViewport)}>
          <Dialog.Popup {...stylex.props(styles.confirmDialog)}>
            <section {...stylex.props(styles.content)}>
              <Dialog.Title {...stylex.props(styles.confirmTitle)}>
                {t('communityInvites.title')}
              </Dialog.Title>
              <search {...stylex.props(inviteeStyles.search)}>
                <TextField
                  type="search"
                  leadingIcon={<Icon name="search" />}
                  name="player"
                  autoCapitalize="none"
                  spellCheck={false}
                  label={t('communityInvites.searchLabel')}
                  helper={t('communityInvites.searchHelp')}
                  value={query}
                  onChange={(event) => {
                    generation.current += 1;
                    invitationRef.current = null;
                    setCopiedInvitation(null);
                    setLoading(false);
                    setError(false);
                    setSelected(null);
                    setInvitation(null);
                    setRows([]);
                    setQuery(event.target.value);
                  }}
                />
                {loading && <p aria-live="polite">{t('communityInvites.searching')}</p>}
                {!loading && !error && query.trim().length >= 3 && rows.length === 0 && (
                  <p>{t('communityInvites.noResults')}</p>
                )}
                {rows.map((person) => (
                  <SurfaceCard key={person.user_id} xstyle={inviteeStyles.card}>
                    <label {...stylex.props(inviteeStyles.option)}>
                      <input
                        type="radio"
                        name="invitee"
                        value={person.user_id}
                        checked={selected === person.user_id}
                        onChange={() => {
                          if (selected === person.user_id) return;
                          setCopiedInvitation(null);
                          setError(false);
                          setSelected(person.user_id);
                        }}
                      />{' '}
                      {person.display_name} — {t('communityInvites.select')}
                    </label>
                  </SurfaceCard>
                ))}
              </search>
              <div {...stylex.props(inviteeStyles.actions)}>
                <Button
                  type="button"
                  disabled={!selected || issuing}
                  busy={issuing}
                  onClick={() => void invite()}
                >
                  {t('communityInvites.invite')}
                </Button>
                {invitation && (
                  <SurfaceCard xstyle={inviteeStyles.card}>
                    <output>
                      <strong>
                        {t('communityInvites.issued')}: {invitation.inviteeName}
                      </strong>
                      <code {...stylex.props(inviteeStyles.token)}>{invitation.token}</code>
                      {t('communityInvites.shareHelp')}
                    </output>
                    <Button type="button" onClick={() => void copyToken()}>
                      {t('communityInvites.copyLink')}
                    </Button>
                    {copiedInvitation === invitation && (
                      <output aria-live="polite">{t('communityInvites.copied')}</output>
                    )}
                  </SurfaceCard>
                )}
                {error && <p role="alert">{t('communityInvites.error')}</p>}
                {issueError && <p role="alert">{t(`communityInvites.${issueError}`)}</p>}
                <Dialog.Close render={<Button variant="secondary" />}>
                  {t('communityAdmin.cancel')}
                </Dialog.Close>
              </div>
            </section>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
