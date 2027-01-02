import * as stylex from '@stylexjs/stylex';
import type { ReactNode, Ref } from 'react';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import type { LeagueDetailResult } from './league-contracts';
import { styles } from './league-page.styles';
import { FormerParticipantNotice, LeagueCommandFeedback, useLeagueBack } from './LeaguePageParts';
import type { LeagueFeedback } from './use-league-commands';

/**
 * Frame ywfn7 and its states: the League name in the bar, the sentence as the one `h1`, then the
 * page's parts.
 */
export function LeaguePageFrame({
  data,
  name,
  action,
  heading,
  body,
  headingRef,
  feedback,
  children
}: {
  data: LeagueDetailResult;
  name: string;
  /** "Manage", for a viewer with something to do. */
  action?: ReactNode;
  heading: string;
  body?: string;
  headingRef: Ref<HTMLHeadingElement>;
  feedback: LeagueFeedback;
  children: ReactNode;
}) {
  const back = useLeagueBack(data);
  return (
    <main data-route-chrome="navigation" {...stylex.props(styles.page)}>
      <TopBar titleAs="p" title={name} back={back} trailing={action} />
      <div {...stylex.props(styles.content)}>
        <PageHeading headingRef={headingRef} title={heading} body={body} />
        <LeagueCommandFeedback feedback={feedback} />
        {data.access_mode === 'former_participant' && (
          <FormerParticipantNotice community={data.community.name} />
        )}
        {children}
      </div>
    </main>
  );
}
