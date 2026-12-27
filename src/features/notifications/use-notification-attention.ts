import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useAuthoritativeRefresh } from '../../lib/use-authoritative-refresh';
import type { NotificationCategory, NotificationDto } from './notification-model';
import { listMyNotificationAttention } from './notifications.functions';

export type AttentionItem = NotificationDto & { deadlineAt: string | null };
export type NotificationAttention = { items: AttentionItem[]; total: number };

const ATTENTION_LIMIT = 20;
const NONE: NotificationAttention = { items: [], total: 0 };

function isAttention(value: unknown): value is NotificationAttention {
  return (
    typeof value === 'object' &&
    value !== null &&
    'items' in value &&
    Array.isArray(value.items) &&
    'total' in value &&
    typeof value.total === 'number'
  );
}

/**
 * The notices that still need an answer, per category, on the shared refresh cadence. `initial` is
 * the All category from the route loader; null when that read failed.
 */
export function useNotificationAttention(
  initial: NotificationAttention | null,
  category: NotificationCategory
) {
  const [state, setState] = useState({
    category,
    data: initial ?? NONE,
    loaded: initial !== null,
    failed: initial === null
  });
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(new Set());
  const generation = useRef(0);
  const currentCategory = useRef(category);
  const mounted = useRef(false);
  // The category last asked for; the loader has already read All unless its read failed. A ref, so
  // the second run of a StrictMode effect asks for nothing.
  const requestedCategory = useRef<NotificationCategory | null>(
    initial && category === 'all' ? category : null
  );

  const load = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const requested = currentCategory.current;
    const token = ++generation.current;
    const isCurrent = () => mounted.current && token === generation.current;
    try {
      const response: unknown = await listMyNotificationAttention({
        data: { category: requested, limit: ATTENTION_LIMIT }
      });
      if (!isAttention(response)) throw new Error('INVALID_NOTIFICATION_ATTENTION');
      if (isCurrent())
        setState({ category: requested, data: response, loaded: true, failed: false });
    } catch (caught) {
      // Rows already shown stay; the page says that some may be missing.
      if (isCurrent())
        setState((current) =>
          current.category === requested
            ? { ...current, failed: true }
            : { category: requested, data: NONE, loaded: false, failed: true }
        );
      throw caught;
    }
  };
  const reload = () => load().catch(() => undefined);
  const loadOnChange = useEffectEvent(() => {
    void reload();
  });

  useAuthoritativeRefresh({ scope: `notification-attention:${category}`, refresh: () => load() });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    currentCategory.current = category;
    if (requestedCategory.current === category) return;
    requestedCategory.current = category;
    loadOnChange();
  }, [category]);

  const current = state.category === category;
  const data = current ? state.data : NONE;
  return {
    items: data.items.map((item) =>
      !item.read_at && readIds.has(item.id) ? { ...item, read_at: item.created_at } : item
    ),
    total: data.total,
    failed: current && state.failed,
    loading: !current || (!state.loaded && !state.failed),
    reload,
    patchRead: (id: string) => setReadIds((ids) => new Set(ids).add(id))
  };
}
