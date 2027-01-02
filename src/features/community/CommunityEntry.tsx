import * as stylex from '@stylexjs/stylex';
import { useCanGoBack, useNavigate, useRouter, type LinkProps } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { ButtonLink } from '../../components/ui/Button/ButtonLink';
import { DuelCourt, type DuelSide } from '../../components/ui/DuelCourt/DuelCourt';
import { FactList, type Fact } from '../../components/ui/FactList/FactList';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { Notice } from '../../components/ui/Notice/Notice';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { StatusIntro } from '../../components/ui/StatusIntro/StatusIntro';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { firstName } from '../../lib/first-name';
import { useHoldPageReread } from '../../lib/page-reread';
import { dayNumber, startTime, zoneName } from '../home/home-format';
import { PlaceRow } from '../home/PlaceRow';
import { CommunitySuggestions } from './CommunitySuggestions';
import type { CommunityEntryState } from './community-entry';
import type { CommunityEntryView } from './community-entry-view';
import { styles } from './community-entry.styles';
import { useCommunityEntry } from './use-community-entry';

type Entry<S extends CommunityEntryState['state']> = Extract<CommunityEntryState, { state: S }>;
type HeadingRef = Ref<HTMLHeadingElement>;

type CommunityEntryProps = {
  initial: CommunityEntryView;
  /** The back link of the top bar; without it, back in history. */
  back?: { to: LinkProps['to']; label: string };
  /** Notices of the page around it. */
  notice?: ReactNode;
};

/** "Today, 10:02" in the player's community zone; without one, UTC and it says so. */
function moment(instant: string, asOf: string, locale: string, timeZone: string | null) {
  const zone = timeZone ?? 'UTC';
  const days = dayNumber(instant, zone) - dayNumber(asOf, zone);
  const day =
    days === 0 || days === -1
      ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day')
      : new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'short',
          timeZone: zone
        }).format(new Date(instant));
  const time = startTime(instant, locale, zone);
  return {
    day: `${day.charAt(0).toLocaleUpperCase(locale)}${day.slice(1)}`,
    time: timeZone === null ? `${time} ${zoneName(instant, locale, zone)}` : time
  };
}

/** The viewer on the left; the inviter, or the community without one, on the right. */
function court(
  left: DuelSide,
  { name, inviter_name }: { name: string; inviter_name: string | null }
) {
  return (
    <DuelCourt
      sides={[
        left,
        inviter_name === null
          ? { tile: true, name, label: name }
          : { name: inviter_name, label: firstName(inviter_name) }
      ]}
    />
  );
}

function Invited({ entry, headingRef }: { entry: Entry<'invited'>; headingRef: HeadingRef }) {
  const { t, i18n } = useTranslation();
  const { name, inviter_name, member_count } = entry;
  const facts: Fact[] = [
    ...(entry.join_policy === 'instant'
      ? []
      : [
          {
            key: 'admin',
            icon: 'user-check' as const,
            title: t('communityEntry.adminLets'),
            meta: t('communityEntry.willNotify')
          }
        ]),
    {
      key: 'matches',
      icon: 'calendar-check',
      title: t('communityEntry.opensUp'),
      meta: t('communityEntry.onlyMembers')
    }
  ];
  return (
    <>
      {court({ claim: true, label: t('communityEntry.you') }, entry)}
      <div {...stylex.props(styles.group)}>
        <PageHeading
          headingRef={headingRef}
          title={
            inviter_name === null
              ? t('communityEntry.invited', { community: name })
              : t('communityEntry.invitedBy', {
                  name: firstName(inviter_name),
                  community: name
                })
          }
        />
        <div {...stylex.props(styles.pills)}>
          {entry.visibility === 'private' && (
            <StatusBadge tone="neutral" icon="lock">
              {t('communityOnboarding.private')}
            </StatusBadge>
          )}
          <StatusBadge tone="neutral" icon="users">
            {t('communityOnboarding.memberCount', {
              count: member_count,
              formattedCount: new Intl.NumberFormat(i18n.resolvedLanguage).format(member_count)
            })}
          </StatusBadge>
        </div>
      </div>
      <section aria-labelledby="entry-if-accept" {...stylex.props(styles.group)}>
        <SectionHeader level={2} id="entry-if-accept" title={t('communityEntry.ifAccept')} />
        <FactList compact facts={facts} />
      </section>
    </>
  );
}

function Waiting({
  entry,
  view,
  headingRef
}: {
  entry: Entry<'waiting'>;
  view: CommunityEntryView;
  headingRef: HeadingRef;
}) {
  const { t, i18n } = useTranslation();
  const step = (title: string, status: 'done' | 'current' | 'next') => (
    <>
      {title}
      <span {...stylex.props(accessibilityStyles.visuallyHidden)}>
        {' '}
        {t(`communityEntry.step.${status}`)}
      </span>
    </>
  );
  return (
    <>
      <StatusIntro
        icon="hourglass"
        tone="amber"
        headingRef={headingRef}
        title={t('communityEntry.waitingTitle')}
        body={t('communityEntry.waitingBody', { community: entry.name })}
      />
      <ListCard render={<ol />}>
        <ListRow
          key="sent"
          isStatic
          compact
          icon="check"
          tone="green"
          title={step(
            t(entry.via_invitation ? 'communityEntry.accepted' : 'communityEntry.sent'),
            'done'
          )}
          meta={t(
            'communityEntry.moment',
            moment(entry.requested_at, view.asOf, i18n.resolvedLanguage ?? 'en', view.timeZone)
          )}
        />
        <ListRow
          key="admin"
          isStatic
          compact
          icon="hourglass"
          tone="amber"
          title={step(t('communityEntry.waitingAdmin'), 'current')}
          meta={t('communityEntry.adminsDecide')}
        />
        <ListRow
          key="open"
          isStatic
          compact
          icon="lock"
          title={step(t('communityEntry.opensUp'), 'next')}
          meta={t(
            entry.via_invitation ? 'communityEntry.privateUntil' : 'communityEntry.openAfter'
          )}
        />
      </ListCard>
    </>
  );
}

function Welcome({
  entry,
  view,
  headingRef
}: {
  entry: Entry<'active'>;
  view: CommunityEntryView;
  headingRef: HeadingRef;
}) {
  const { t } = useTranslation();
  return (
    <>
      {court({ name: view.viewerName, label: t('communityEntry.you') }, entry)}
      <PageHeading
        headingRef={headingRef}
        title={t('communityEntry.welcomeTitle', { community: entry.name })}
        body={t('communityEntry.welcomeBody')}
      />
      {view.places.length > 0 && (
        <section aria-labelledby="entry-places" {...stylex.props(styles.group)}>
          <SectionHeader level={2} id="entry-places" title={t('home.places.title')} />
          <ListCard>
            {view.places.map((place) => (
              <PlaceRow key={place.event_id} place={place} timezone={view.timeZone} />
            ))}
          </ListCard>
        </section>
      )}
    </>
  );
}

/** Declined, and an invitation that cannot be used: neither says more than that. */
function Closed({
  entry,
  view,
  headingRef
}: {
  entry: Entry<'declined' | 'unavailable'>;
  view: CommunityEntryView;
  headingRef: HeadingRef;
}) {
  const { t } = useTranslation();
  return (
    <>
      {entry.state === 'declined' ? (
        <StatusIntro
          icon="x"
          tone="red"
          headingRef={headingRef}
          title={t('communityEntry.declinedTitle')}
          body={[
            t('communityEntry.declinedBody', { community: entry.name }),
            view.other && t('communityEntry.othersStay')
          ]
            .filter(Boolean)
            .join(' ')}
        />
      ) : (
        <StatusIntro
          icon="calendar-x"
          tone="neutral"
          headingRef={headingRef}
          title={t('communityEntry.expiredTitle')}
          body={t('communityEntry.expiredBody')}
        />
      )}
      <CommunitySuggestions communities={view.suggestions} />
    </>
  );
}

/** An invitation, or what became of the player's own request. */
const titleKey = (entry: CommunityEntryState) =>
  'via_invitation' in entry && !entry.via_invitation
    ? 'communityEntry.requestBar'
    : 'communityEntry.bar';

/**
 * Frames iyZrO, MrHkt, yhbXD, ah9u1 and OHUaT: one screen for what the player and one community are
 * to each other, on its own route and inside a notification.
 */
export function CommunityEntry({ initial, back, notice }: CommunityEntryProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  // This page reads its own status again: the loader only seeded it.
  useHoldPageReread();
  const { view, changes, pending, failure, online, accept, retry } = useCommunityEntry(initial);
  const { entry } = view;
  const heading = useRef<HTMLHeadingElement>(null);
  const announcement = useRef<HTMLOutputElement>(null);

  useEffect(() => {
    if (!changes) return;
    heading.current?.focus();
    // Filled after the fact, so the live region announces it.
    if (announcement.current) announcement.current.textContent = heading.current?.textContent ?? '';
  }, [changes]);

  const goBack = () => {
    if (canGoBack) router.history.back();
    else void navigate({ to: back?.to ?? '/dashboard' });
  };

  const actions = () => {
    switch (entry.state) {
      case 'invited':
        return (
          <>
            <Button
              busy={pending}
              disabled={pending || online !== true}
              focusableWhenDisabled
              onClick={() => void accept()}
            >
              {t(pending ? 'notifications.accepting' : 'notifications.accept')}
            </Button>
            <Button variant="ghost" size="md" disabled={pending} onClick={goBack}>
              {t('communityEntry.notNow')}
            </Button>
          </>
        );
      case 'active':
        return (
          <>
            <ButtonLink to="/community/$communityId" params={{ communityId: view.communityId! }}>
              {t('communityFind.goTo', { name: entry.name })}
            </ButtonLink>
            {view.other && (
              <ButtonLink
                variant="ghost"
                size="md"
                to="/dashboard"
                search={{ community: view.other.id }}
              >
                {t('communityEntry.stay', { name: view.other.name })}
              </ButtonLink>
            )}
          </>
        );
      default:
        return <ButtonLink to="/dashboard">{t('communityEntry.backHome')}</ButtonLink>;
    }
  };

  return (
    <main
      {...stylex.props(styles.page)}
      data-route-chrome="navigation"
      data-community-entry={entry.state}
    >
      <TopBar
        titleAs="p"
        title={t(titleKey(entry))}
        {...(back ? { back } : { backAction: { label: t('notifications.back'), onClick: goBack } })}
      />
      <div {...stylex.props(styles.status)}>
        <output aria-live="polite">
          {online === false && <Notice tone="warning">{t('notifications.offline')}</Notice>}
        </output>
        <output
          ref={announcement}
          aria-live="polite"
          {...stylex.props(accessibilityStyles.visuallyHidden)}
        />
        {/* Only an unanswered accept has something to look up; a refused one was read again. */}
        {failure === 'unconfirmed' && (
          <Notice
            tone="warning"
            role="alert"
            action={
              <Button variant="secondary" size="sm" disabled={online !== true} onClick={retry}>
                {t('communityEntry.checkAgain')}
              </Button>
            }
          >
            {t('communityEntry.unconfirmed')}
          </Notice>
        )}
        {notice}
      </div>
      <div {...stylex.props(styles.content)}>
        {entry.state === 'invited' ? (
          <Invited entry={entry} headingRef={heading} />
        ) : entry.state === 'waiting' ? (
          <Waiting entry={entry} view={view} headingRef={heading} />
        ) : entry.state === 'active' ? (
          <Welcome entry={entry} view={view} headingRef={heading} />
        ) : (
          <Closed entry={entry} view={view} headingRef={heading} />
        )}
        {failure === 'refused' && (
          <p role="alert" {...stylex.props(styles.alert)}>
            {t('communityEntry.acceptFailed')}
          </p>
        )}
      </div>
      <StickyActions as="footer">{actions()}</StickyActions>
    </main>
  );
}
