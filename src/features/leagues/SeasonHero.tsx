import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { accessibilityStyles } from '../../components/accessibility.styles';
import { HeroCard } from '../../components/ui/HeroCard/HeroCard';
import { styles } from './season-hero.styles';

type Season =
  | {
      /** No end date: only "Started 1 Sep". */
      start: string;
      end?: undefined;
    }
  | {
      start: string;
      end: string;
      /** "3 weeks left". */
      left?: string;
      /** From `seasonProgress`. */
      progress: number;
      /** The bar and its dates as a sentence, read instead of them. */
      summary: string;
    };

type SeasonHeroProps = {
  /** Left out on the League's own page, like `badge` and `action`. */
  name?: string;
  /** A `StatusBadge`. */
  badge?: ReactNode;
  /** "#2"; left out while the viewer has no place, and then `label` says so. */
  figure?: string;
  /** Left out when the place could not be read. */
  label?: string;
  detail?: string;
  season?: Season;
  /** A secondary `ButtonLink`. */
  action?: ReactNode;
  /** Layout only: margins, grid placement. */
  xstyle?: StyleXStyles;
};

function SeasonBar({ season }: { season: Season }) {
  if (season.end === undefined)
    return (
      <div {...stylex.props(styles.ends)}>
        <span>{season.start}</span>
      </div>
    );
  return <SeasonRange season={season} />;
}

/** True while the texts of the row, each in its own span, are wider together than the row. */
function useCrowded() {
  const row = useRef<HTMLDivElement>(null);
  const [crowded, setCrowded] = useState(false);
  useLayoutEffect(() => {
    const node = row.current;
    if (!node) return undefined;
    const measure = () => {
      const gap = Number.parseFloat(getComputedStyle(node).columnGap) || 0;
      const texts = [...node.children].map((item) => item.firstElementChild);
      const needed = texts.reduce(
        (sum, text) => sum + (text instanceof HTMLElement ? text.offsetWidth : 0),
        gap * (texts.length - 1)
      );
      setCrowded(needed > node.clientWidth);
    };
    measure();
    // A web font changes the widths without resizing the row.
    void document.fonts?.ready.then(measure);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  });
  return { row, crowded };
}

function SeasonRange({ season }: { season: Extract<Season, { end: string }> }) {
  const { row, crowded } = useCrowded();
  const played = `${Number((Math.min(1, Math.max(0, season.progress)) * 100).toFixed(2))}%`;
  return (
    <div>
      <p {...stylex.props(accessibilityStyles.visuallyHidden)}>{season.summary}</p>
      <div aria-hidden="true" {...stylex.props(styles.season)}>
        <div {...stylex.props(styles.bar)}>
          <span {...stylex.props(styles.played(played))} />
          <span {...stylex.props(styles.remaining)} />
        </div>
        <div ref={row} data-stacked={crowded || undefined} {...stylex.props(styles.ends)}>
          <span {...stylex.props(styles.start)}>
            <span>{season.start}</span>
          </span>
          {season.left && (
            <span {...stylex.props(styles.left, crowded && styles.ownLine)}>
              <span>{season.left}</span>
            </span>
          )}
          <span {...stylex.props(styles.end)}>
            <span>{season.end}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

/** Frame cvn5j: the viewer's place in a season and how far the season has run. */
export function SeasonHero({
  name,
  badge,
  figure,
  label,
  detail,
  season,
  action,
  xstyle
}: SeasonHeroProps) {
  return (
    <HeroCard
      header={
        (name || badge) && (
          <div {...stylex.props(styles.leagueRow)}>
            {name && <h2 {...stylex.props(styles.name)}>{name}</h2>}
            {badge}
          </div>
        )
      }
      figure={figure}
      label={label}
      detail={detail}
      xstyle={xstyle}
    >
      {season && <SeasonBar season={season} />}
      {action}
    </HeroCard>
  );
}
