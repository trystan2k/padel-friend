import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { Button } from '../../components/ui/Button/Button';
import { CommunityCard } from '../../components/ui/CommunityCard/CommunityCard';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { ui } from './community-onboarding.styles';
import type { ListedCommunity } from './use-community-discovery';
import type { JoinState, useCommunityJoin } from './use-community-join';

type Joins = ReturnType<typeof useCommunityJoin>;

type CommunityResultsProps = {
  rows: ListedCommunity[];
  joins: Joins;
  /** 3 under a section heading. */
  headingLevel?: 2 | 3;
  /** Names the list the cards are in, for a join to be shown in the same place later. */
  list?: string;
};

const messages: Partial<Record<JoinState, string>> = {
  notEligible: 'communityFind.notEligible',
  inactive: 'communityFind.inactive',
  failed: 'communityOnboarding.joinFailed',
  offline: 'communityOnboarding.offline'
};

/** One card per community, changed in place by joining it. */
export function CommunityResults({ rows, joins, headingLevel = 2, list }: CommunityResultsProps) {
  const { t } = useTranslation();
  const { changed } = joins;
  return (
    <>
      {rows.map((community, index) => (
        <ResultCard
          key={community.id}
          community={community}
          headingLevel={headingLevel}
          state={
            joins.states[community.id] ??
            (community.relation === 'requested' ? 'requested' : undefined)
          }
          memberCount={joins.joined[community.id]?.community.member_count}
          onJoin={() => void joins.join(community, index, list)}
        />
      ))}
      <div aria-live="polite" {...stylex.props(accessibilityStyles.visuallyHidden)}>
        {changed &&
          t(
            changed.state === 'joined'
              ? 'communityFind.joinedAnnounce'
              : 'communityFind.requestedAnnounce',
            { name: changed.name }
          )}
      </div>
    </>
  );
}

function ResultCard({
  community,
  headingLevel,
  state,
  memberCount = community.member_count,
  onJoin
}: {
  community: ListedCommunity;
  headingLevel: 2 | 3;
  state: JoinState | undefined;
  memberCount?: number;
  onJoin: () => void;
}) {
  const { t, i18n } = useTranslation();
  const card = useRef<HTMLDivElement>(null);
  const previous = useRef(state);
  const offersAction =
    state === undefined || state === 'joining' || state === 'failed' || state === 'offline';

  // The button is gone, so focus stays on its card, unless the player has moved on.
  useEffect(() => {
    const answered = previous.current === 'joining';
    previous.current = state;
    if (!answered || offersAction) return;
    const focused = document.activeElement;
    if (focused === document.body || card.current?.contains(focused)) card.current?.focus();
  }, [state, offersAction]);

  const instant = community.join_policy === 'instant';
  const joining = state === 'joining';
  const message = state && messages[state];
  const label = joining ? (instant ? 'joining' : 'requesting') : instant ? 'join' : 'requestToJoin';
  const name = joining
    ? instant
      ? 'communityFind.joiningName'
      : 'communityFind.requestingName'
    : instant
      ? 'communityFind.joinName'
      : 'communityFind.requestName';

  return (
    <CommunityCard
      ref={card}
      headingLevel={headingLevel}
      glyph={Array.from(community.name)[0]?.toLocaleUpperCase(i18n.resolvedLanguage) ?? ''}
      name={community.name}
      meta={
        <>
          <span>{community.city_label || t('communityOnboarding.cityUnknown')}</span>
          {' · '}
          <span>
            {t('communityOnboarding.memberCount', {
              count: memberCount,
              formattedCount: new Intl.NumberFormat(i18n.resolvedLanguage).format(memberCount)
            })}
          </span>
        </>
      }
      status={
        state === 'joined' ? (
          <StatusBadge tone="positive" icon="check">
            {t('communityFind.joined')}
          </StatusBadge>
        ) : state === 'requested' ? (
          <StatusBadge tone="warning">{t('communityFind.requested')}</StatusBadge>
        ) : undefined
      }
      action={
        offersAction && (
          <Button
            size="sm"
            variant={instant ? 'primary' : 'secondary'}
            aria-label={t(name, { name: community.name })}
            busy={joining}
            // Focus stays on it while the answer is on its way.
            focusableWhenDisabled
            onClick={onJoin}
          >
            {t(`communityOnboarding.${label}`)}
          </Button>
        )
      }
    >
      {/* An alert is announced when it appears; a live region mounted with its text may not be. */}
      {message && (
        <p role="alert" {...stylex.props(ui.error)}>
          {t(message)}
        </p>
      )}
    </CommunityCard>
  );
}
