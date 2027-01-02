import * as stylex from '@stylexjs/stylex';
import { useEffect, useEffectEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { CommunityResults } from './CommunityResults';
import { find } from './community-find.styles';
import type { ListedCommunity } from './use-community-discovery';
import { useCommunityJoin } from './use-community-join';

const login = () => window.location.assign('/login?next=/community/find');

/** Two communities the player can join straight away, and the way to all of them. */
export function CommunitySuggestions({
  communities,
  onJoined
}: {
  communities: ListedCommunity[];
  /** A join that made the player a member. */
  onJoined?: (communityId: string) => void;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const joins = useCommunityJoin({ onExpired: login });
  const joinedId = joins.lastJoined?.id;
  const announce = useEffectEvent((id: string) => onJoined?.(id));
  useEffect(() => {
    if (joinedId) announce(joinedId);
  }, [joinedId]);
  // Fixed on arrival: a card the player joins stays.
  const [shown] = useState(() =>
    communities
      .filter(
        (community) => community.join_policy === 'instant' && community.relation !== 'requested'
      )
      .slice(0, 2)
  );
  if (!shown.length) return null;
  return (
    <section aria-labelledby={headingId} {...stylex.props(find.group)}>
      <SectionHeader
        level={2}
        id={headingId}
        title={t('communityFind.suggestionsTitle')}
        link={<TextLink to="/community/find">{t('communityFind.seeAll')}</TextLink>}
      />
      <CommunityResults rows={shown} joins={joins} headingLevel={3} />
    </section>
  );
}
