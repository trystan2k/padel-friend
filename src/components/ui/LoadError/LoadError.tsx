import { useOwnRetry } from '../../RefreshStatusProvider';
import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { accessibilityStyles } from '../../accessibility.styles';
import { Button } from '../Button/Button';
import { EmptyState } from '../EmptyState/EmptyState';

type LoadErrorProps = {
  /** Replaces the default "This didn't load". */
  title?: string;
  body?: string;
  /** May be asynchronous. If the card is still here when it settles, the retry has failed. */
  onRetry: () => void | Promise<unknown>;
  headingLevel?: 1 | 2 | 3;
  /**
   * The card replaced content after an action, so it is announced. Without it this is the first
   * load and focus goes to the heading.
   */
  afterAction?: boolean;
  /**
   * For a card that its own retry replaces with a new one: the caller holds the retry, `onRetry`
   * only starts it, and this says where it stands (`null` before the first).
   */
  attempt?: 'running' | 'failed' | null;
  xstyle?: StyleXStyles;
};

/** Frame koEMK: stands in place of content that can be tried again. */
export function LoadError({
  title,
  body,
  onRetry,
  headingLevel,
  afterAction = false,
  attempt,
  xstyle
}: LoadErrorProps) {
  useOwnRetry();
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const retriedBefore = useRef(Boolean(attempt));
  const running = useRef(false);
  const mounted = useRef(false);
  const [ownBusy, setBusy] = useState(false);
  const [ownFailed, setFailed] = useState(false);
  const busy = ownBusy || attempt === 'running';
  // The card that shows a caller's failure may be new: it says so one turn after it appears, since a
  // live region is only spoken when it changes.
  const [said, setSaid] = useState(false);
  const failed = ownFailed || (attempt === 'failed' && said);
  useEffect(() => {
    const turn = setTimeout(() => setSaid(attempt === 'failed'));
    return () => clearTimeout(turn);
  }, [attempt]);
  const shownTitle = title ?? t('loadError.title');

  useEffect(() => {
    mounted.current = true;
    if (retriedBefore.current) {
      // This card replaced the one that was retried: focus goes back to its button, unless the
      // reader has moved on.
      if (document.activeElement === document.body) button.current?.focus();
    } else if (!afterAction) heading.current?.focus();
    return () => {
      mounted.current = false;
    };
  }, [afterAction]);

  async function retry() {
    if (attempt !== undefined) {
      // The caller holds this retry and says where it stands.
      void onRetry();
      return;
    }
    if (running.current) return;
    running.current = true;
    setBusy(true);
    // Cleared first, so a second failure is announced again.
    setFailed(false);
    try {
      await onRetry();
    } catch {
      // The card stays and says so below.
    }
    running.current = false;
    if (!mounted.current) return;
    setBusy(false);
    setFailed(true);
  }

  return (
    <>
      <EmptyState
        icon="wifi-off"
        tone="amber"
        title={shownTitle}
        body={body ?? t('loadError.body')}
        headingRef={heading}
        {...(headingLevel && { headingLevel })}
        {...(afterAction && { role: 'alert' as const })}
        {...(xstyle && { xstyle })}
        actions={
          <Button
            ref={button}
            size="md"
            busy={busy}
            focusableWhenDisabled
            onClick={() => void retry()}
          >
            {t('loadError.retry')}
          </Button>
        }
      />
      <output {...stylex.props(accessibilityStyles.visuallyHidden)}>
        {failed ? shownTitle : ''}
      </output>
    </>
  );
}
