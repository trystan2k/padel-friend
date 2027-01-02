import { useEffect, useRef, useState } from 'react';
import { useHoldPageReread } from './page-reread';

type LoadMoreOptions<Page, Item> = {
  /** The loader's first page. A new one starts over. */
  base: Page;
  itemsOf: (page: Page) => readonly Item[];
  idOf: (item: Item) => string;
  /** Reads the page after `last`, or null when there is none. */
  nextPage: (last: Page) => (() => Promise<Page>) | null;
  /** The items in the order they are rendered: what keyboard users tab through. */
  order: (items: Item[]) => Item[];
  /** The DOM id of the link of an item. */
  linkId: (id: string) => string;
};

/**
 * A list that grows page by page under the loader's first one. Focus moves to the first new item,
 * or to the status when nothing new arrived and no page is left, and a failed page keeps the list.
 */
export function useLoadMore<Page, Item>({
  base,
  itemsOf,
  idOf,
  nextPage,
  order,
  linkId
}: LoadMoreOptions<Page, Item>) {
  // Continuation pages belong to the loader result they continue; a refreshed loader starts over.
  const [more, setMore] = useState<{ base: Page; items: Item[]; last: Page } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const focusAfterLoad = useRef<{ link: string } | { status: true } | null>(null);
  const statusRef = useRef<HTMLOutputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const continued = more && more.base === base ? more : null;
  useHoldPageReread(continued !== null);
  // One entry per id across the first page and every continuation page (a row can appear on two
  // pages when it moves between them); the latest copy wins.
  const byId = new Map<string, Item>();
  for (const item of [...itemsOf(base), ...(continued?.items ?? [])]) byId.set(idOf(item), item);
  const last = continued?.last ?? base;

  useEffect(() => {
    const target = focusAfterLoad.current;
    if (!target) return;
    focusAfterLoad.current = null;
    if ('link' in target) document.getElementById(linkId(target.link))?.focus();
    else statusRef.current?.focus();
  });

  const showMore = async () => {
    const load = nextPage(last);
    if (loading || !load) return;
    setLoading(true);
    setFailed(false);
    try {
      const page = await load();
      // Focus only follows the response if the player is still on the button that asked for it;
      // anyone who moved on while it was pending stays exactly where they are.
      const ownsFocus = buttonRef.current !== null && document.activeElement === buttonRef.current;
      const merged = new Map(byId);
      for (const item of itemsOf(page)) merged.set(idOf(item), item);
      // Keyboard users continue from the first newly loaded item in RENDERED order. With nothing
      // new and no button left, they land on the completion status instead.
      const fresh = order([...merged.values()]).find((item) => !byId.has(idOf(item)));
      focusAfterLoad.current = !ownsFocus
        ? null
        : fresh
          ? { link: idOf(fresh) }
          : nextPage(page)
            ? null
            : { status: true };
      setMore({ base, items: [...(continued?.items ?? []), ...itemsOf(page)], last: page });
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  return {
    items: order([...byId.values()]),
    last,
    loading,
    failed,
    showMore,
    statusRef,
    buttonRef
  };
}
