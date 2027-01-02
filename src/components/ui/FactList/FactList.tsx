import type { ComponentProps, ReactElement, ReactNode } from 'react';
import type { GlyphTileTone } from '../GlyphTile/GlyphTile';
import type { IconName } from '../Icon/Icon';
import { ListCard } from '../ListCard/ListCard';
import { ListRow } from '../ListRow/ListRow';

export type Fact = {
  key: string;
  icon: IconName;
  tone?: GlyphTileTone;
  title: ReactNode;
  meta?: ReactNode;
  /** A router `Link` or `button`: the row becomes that control, with a chevron. */
  render?: ReactElement<Record<string, unknown>>;
};

type FactListProps = Pick<ComponentProps<typeof ListCard>, 'aria-label' | 'aria-labelledby'> & {
  facts: readonly Fact[];
  compact?: ComponentProps<typeof ListRow>['compact'];
  xstyle?: ComponentProps<typeof ListCard>['xstyle'];
};

/** Facts about a result, as a list of `ListRow`s. A row is plain text unless it has `render`. */
export function FactList({ facts, compact, ...props }: FactListProps) {
  return (
    <ListCard {...props}>
      {facts.map(({ key, render, ...fact }) => (
        <ListRow
          key={key}
          {...fact}
          compact={compact}
          {...(render ? { render } : { isStatic: true })}
        />
      ))}
    </ListCard>
  );
}
