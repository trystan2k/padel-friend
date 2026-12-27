import * as stylex from '@stylexjs/stylex';
import { Children, isValidElement, type ComponentProps, type ReactNode } from 'react';
import { Card } from '../Card/Card';
import { styles } from './list-card.styles';

type ListCardProps = Pick<
  ComponentProps<typeof Card>,
  'render' | 'ref' | 'xstyle' | 'aria-label' | 'aria-labelledby'
> & {
  /** One child per row. Rows bring their own padding and an inset focus ring. */
  children: ReactNode;
};

/** Decorative line between rows: the look of `Divider` without its separator role. */
export function RowDivider() {
  return <span aria-hidden="true" {...stylex.props(styles.divider)} />;
}

/**
 * Frame sq1zf. A list by default; `render` with another element (a section of settings) drops the
 * list semantics, while `ul` and `ol` keep them.
 */
export function ListCard({ render, xstyle, children, ...props }: ListCardProps) {
  const isList =
    render === undefined ||
    (isValidElement(render) && (render.type === 'ul' || render.type === 'ol'));
  const Row = isList ? 'li' : 'div';
  return (
    <Card
      {...props}
      render={render ?? <ul />}
      // Safari drops list semantics from a list without markers.
      {...(isList && { role: 'list' })}
      xstyle={[styles.card, xstyle]}
    >
      {Children.toArray(children).map((child, index) => (
        <Row key={isValidElement(child) ? child.key : index} {...stylex.props(styles.row)}>
          {index > 0 && <RowDivider />}
          {child}
        </Row>
      ))}
    </Card>
  );
}
