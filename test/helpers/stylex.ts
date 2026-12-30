import * as stylex from '@stylexjs/stylex';
import type { StyleXStyles } from '@stylexjs/stylex';

/** Whether the element carries every class of a style. */
export function hasStyle(element: Element, style: StyleXStyles) {
  return stylex
    .props(style)
    .className!.split(' ')
    .every((name) => element.classList.contains(name));
}
