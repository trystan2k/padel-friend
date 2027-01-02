import { Button as BaseButton } from '@base-ui/react/button';
import * as stylex from '@stylexjs/stylex';
import { Link, type NavigateOptions } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { BottomSheet } from '../../components/ui/BottomSheet/BottomSheet';
import { Button } from '../../components/ui/Button/Button';
import { CommunityRow } from '../../components/ui/CommunityRow/CommunityRow';
import { CommunitySwitcher } from '../../components/ui/CommunitySwitcher/CommunitySwitcher';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { ListRow } from '../../components/ui/ListRow/ListRow';
import { Notice } from '../../components/ui/Notice/Notice';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { listMyCommunities } from './community.functions';
import { switcherStyles as s } from './community-switcher-sheet.styles';
import type { MyCommunity } from './my-communities';
import { failureText, useCommunitySwitch, type SwitchVerdict } from './use-community-switch';

type Member = Extract<MyCommunity, { relation: 'member' }>;
type Waiting = Exclude<MyCommunity, Member>;

type CommunitySwitcherSheetProps<Data> = {
  /** The memberships' names, shown alone when `myCommunities` could not be read. */
  communities: readonly { id: string; name: string }[];
  /** Null when it could not be read. */
  myCommunities: readonly MyCommunity[] | null;
  /** The community on screen; null stands for all of them, or for none it can show. */
  selectedId: string | null;
  /** Offers all communities at once, as the first row. */
  allowAll?: boolean;
  look?: 'pill' | 'heading';
  /** The address of the page for one community. */
  destination: (communityId: string | null) => NavigateOptions;
  /** Whether the data of that address can be shown. */
  read: (data: Data) => SwitchVerdict;
};

/** The communities as the server has them now; undefined until it answers, null when it cannot. */
function useFreshCommunities(open: boolean) {
  const [fresh, setFresh] = useState<{ value: MyCommunity[] | null }>();
  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    const keep = (value: MyCommunity[] | null) => {
      if (current) setFresh({ value });
    };
    listMyCommunities().then(keep, () => keep(null));
    return () => {
      current = false;
      setFresh(undefined);
    };
  }, [open]);
  return fresh;
}

/**
 * The community switcher (frames OdU52, A8FSXv, KjqMC): the trigger and the sheet it opens. Hidden
 * without a membership.
 */
export function CommunitySwitcherSheet<Data>({
  communities,
  myCommunities,
  selectedId,
  allowAll = false,
  look,
  destination,
  read
}: CommunitySwitcherSheetProps<Data>) {
  const { t, i18n } = useTranslation();
  const { pending, failure, switchTo, cancel, dismiss } = useCommunitySwitch();
  const [asked, setAsked] = useState(false);
  const failed = failure && !failure.onPage ? failure : null;
  const open = asked || failed !== null;
  const fresh = useFreshCommunities(open);
  const trigger = useRef<HTMLButtonElement>(null);
  const failedRow = useRef<HTMLButtonElement>(null);

  if (communities.length === 0) return null;

  const locale = i18n.resolvedLanguage ?? i18n.language;
  const number = new Intl.NumberFormat(locale);
  const all = t('matches.allCommunities');
  const nameOf = (id: string | null) =>
    id === null
      ? allowAll
        ? all
        : null
      : (communities.find((community) => community.id === id)?.name ?? null);
  const shownId = pending ? pending.id : selectedId;
  const shownName = pending ? pending.name : nameOf(selectedId);

  const data = fresh ? fresh.value : myCommunities;
  const members: (Member | { id: string; name: string })[] = data
    ? data.filter((community) => community.relation === 'member')
    : [...communities];
  const gone = failed?.reason === 'notMember' ? failed.id : null;
  // The community on screen first, then by name: the order holds while the sheet is open.
  const rows = members
    .filter(({ id }) => id !== gone)
    .sort(
      (a, b) =>
        Number(b.id === selectedId) - Number(a.id === selectedId) ||
        a.name.localeCompare(b.name, locale)
    );
  // Invitations before requests, each by name.
  const waiting = data
    ?.filter((community): community is Waiting => community.relation !== 'member')
    .sort(
      (a, b) =>
        Number(b.relation === 'invited') - Number(a.relation === 'invited') ||
        a.name.localeCompare(b.name, locale)
    );

  const close = () => {
    setAsked(false);
    dismiss();
  };
  const choose = (id: string | null, name: string) => {
    close();
    if (id === shownId) return;
    // Back to the community on screen: the switch in flight is dropped.
    if (id === selectedId) return cancel();
    switchTo({
      id,
      name,
      current: nameOf(selectedId) ?? '',
      destination: destination(id),
      read
    });
  };
  const rowButton = (id: string | null, name: string) => (
    <BaseButton
      ref={failed && failed.id === id ? failedRow : undefined}
      onClick={() => choose(id, name)}
    />
  );

  const memberNote = (community: Member | { id: string; name: string }) => {
    if (!('relation' in community)) return undefined;
    const count = t('communitySwitcher.members', {
      count: community.member_count,
      formatted: number.format(community.member_count)
    });
    return community.role === 'admin' ? t('communitySwitcher.admin', { members: count }) : count;
  };
  const review = (community: Member | { id: string; name: string }): ReactNode => {
    if (!('relation' in community) || community.role !== 'admin') return undefined;
    const count = community.pending_count ?? 0;
    return count > 0 ? (
      <StatusBadge tone="warning">
        {t('communitySwitcher.toReview', { count, formatted: number.format(count) })}
      </StatusBadge>
    ) : undefined;
  };
  const waitingNote = (community: Waiting) => {
    if (community.relation === 'invited')
      return community.inviter_name === null
        ? t('communitySwitcher.invited')
        : t('communitySwitcher.invitedBy', { name: community.inviter_name });
    return t('communitySwitcher.asked', {
      when: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
        -community.days_ago,
        'day'
      )
    });
  };

  return (
    <>
      <CommunitySwitcher
        ref={trigger}
        look={look}
        name={shownName ?? t('communitySwitcher.choose')}
        label={
          shownName === null
            ? t('communitySwitcher.choose')
            : t('communitySwitcher.trigger', { community: shownName })
        }
        all={allowAll && shownId === null}
        expanded={open}
        onClick={() => {
          dismiss();
          setAsked(true);
        }}
      />
      <BottomSheet
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={t('communitySwitcher.title')}
        {...(!failed && { description: t('communitySwitcher.description') })}
        returnFocus={trigger}
        {...(failed && failed.reason !== 'notMember' && { initialFocus: failedRow })}
        actions={
          <Button variant="secondary" size="md" onClick={close}>
            {t('communitySwitcher.close')}
          </Button>
        }
      >
        {failed && (
          <Notice tone="error" role="alert">
            {failureText(t, failed)}
          </Notice>
        )}
        <ListCard xstyle={s.card} aria-label={t('communitySwitcher.title')}>
          {[
            ...(allowAll
              ? [
                  <CommunityRow
                    key="all"
                    name={all}
                    icon="users"
                    state={shownId === null ? 'current' : 'other'}
                    render={rowButton(null, all)}
                  />
                ]
              : []),
            ...rows.map((community) => (
              <CommunityRow
                key={community.id}
                name={community.name}
                glyph={Array.from(community.name.trim())[0]?.toUpperCase()}
                note={memberNote(community)}
                status={review(community)}
                state={community.id === shownId ? 'current' : 'other'}
                render={rowButton(community.id, community.name)}
              />
            ))
          ]}
        </ListCard>
        {waiting && waiting.length > 0 && (
          <section aria-labelledby="switcher-waiting" {...stylex.props(s.group)}>
            <SectionHeader
              level={3}
              id="switcher-waiting"
              title={t('communitySwitcher.notInYet')}
            />
            <ListCard xstyle={s.card}>
              {waiting.map((community) => (
                <CommunityRow
                  key={community.id}
                  name={community.name}
                  glyph={Array.from(community.name.trim())[0]?.toUpperCase()}
                  state="waiting"
                  note={waitingNote(community)}
                  status={
                    <StatusBadge tone="warning">
                      {t(
                        community.relation === 'invited'
                          ? 'communitySwitcher.invitedPill'
                          : 'communitySwitcher.requestedPill'
                      )}
                    </StatusBadge>
                  }
                  render={
                    <Link
                      to="/community/$communityId/join"
                      params={{ communityId: community.id }}
                      onClick={close}
                    />
                  }
                />
              ))}
            </ListCard>
          </section>
        )}
        <ListCard xstyle={s.card}>
          <ListRow
            title={t('communitySwitcher.find')}
            meta={t('communitySwitcher.findNote')}
            icon="search"
            render={<Link to="/community/find" onClick={close} />}
          />
          <ListRow
            title={t('communitySwitcher.start')}
            meta={t('communitySwitcher.startNote')}
            icon="plus"
            render={<Link to="/community/find" search={{ view: 'create' }} onClick={close} />}
          />
        </ListCard>
        {/* Marks this sheet, so a late failure does not take it for another dialog. */}
        <span data-community-switcher hidden />
      </BottomSheet>
    </>
  );
}

/** Keeps the size of the sections of a community that is being left, without their content. */
export function SwitchingContent({
  switching,
  children
}: {
  switching: boolean;
  children: ReactNode;
}) {
  return (
    <div aria-busy={switching || undefined} {...stylex.props(s.veil, switching && s.hidden)}>
      {children}
    </div>
  );
}

/** Mounted once by the protected layout: announces a switch and reports one that failed late. */
export function CommunitySwitchStatus() {
  const { t } = useTranslation();
  const { shown, failure } = useCommunitySwitch();
  return (
    <>
      <div aria-live="polite" {...stylex.props(accessibilityStyles.visuallyHidden)}>
        {shown !== null && t('communitySwitcher.nowShowing', { community: shown })}
      </div>
      {failure?.onPage && (
        <div {...stylex.props(s.pageNotice)}>
          <Notice tone="error" role="alert">
            {failureText(t, failure)}
          </Notice>
        </div>
      )}
    </>
  );
}
