import type { StyleXStyles } from '@stylexjs/stylex';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { CommunityRow } from '../../components/ui/CommunityRow/CommunityRow';
import { ListCard } from '../../components/ui/ListCard/ListCard';
import { StatusBadge } from '../../components/ui/StatusBadge/StatusBadge';
import { firstName } from '../../lib/first-name';
import type { WaitingCommunity } from './waiting-communities';

/** Open invitations and pending requests, each row opening its entry screen. */
export function WaitingCommunityList({
  communities,
  onOpen,
  xstyle,
  label
}: {
  communities: WaitingCommunity[];
  onOpen?: () => void;
  xstyle?: StyleXStyles;
  label?: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;

  const note = (community: WaitingCommunity) => {
    if (community.relation === 'invited')
      return community.inviter_name === null
        ? t('communitySwitcher.invited')
        : t('communitySwitcher.invitedBy', { name: firstName(community.inviter_name) });
    return t('communitySwitcher.asked', {
      when: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
        -community.days_ago,
        'day'
      )
    });
  };

  return (
    <ListCard {...(xstyle && { xstyle })} {...(label && { 'aria-label': label })}>
      {communities.map((community) => (
        <CommunityRow
          key={community.id}
          name={community.name}
          glyph={Array.from(community.name.trim())[0]?.toUpperCase()}
          state="waiting"
          note={note(community)}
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
              {...(onOpen && { onClick: onOpen })}
            />
          }
        />
      ))}
    </ListCard>
  );
}
