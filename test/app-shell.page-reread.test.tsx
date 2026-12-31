/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LevelReviewDto } from '../src/features/level-reviews/level-review-contracts';
import { PlayerLevelReviewHistory } from '../src/features/level-reviews/PlayerLevelReviewHistory';
import { createI18n } from '../src/i18n/config';
import { isPageRereadHeld, rereadMounted } from '../src/lib/authoritative-refresh';
import { usePageReread } from '../src/lib/use-page-reread';

const mocks = vi.hoisted(() => ({
  invalidate: vi.fn<() => Promise<void>>().mockResolvedValue(),
  list: vi.fn<() => Promise<unknown>>(),
  href: '/level-reviews'
}));

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ invalidate: mocks.invalidate }),
  useRouterState: () => mocks.href,
  Link: ({ children }: { children?: React.ReactNode }) => <a href="/">{children}</a>
}));
vi.mock('../src/features/level-reviews/level-review.functions', () => ({
  listMyLevelReviewRequests: mocks.list
}));

afterEach(cleanup);

const review = (id: string, range: number): LevelReviewDto => ({
  id,
  status: 'rejected',
  snapshot_display_level: 3,
  snapshot_reliability_percent: 50,
  requested_min_level: range,
  requested_max_level: range + 1,
  reason: 'Played a tournament',
  evidence: null,
  created_at: '2026-05-01T10:00:00Z',
  under_review_at: null,
  canceled_at: null,
  decided_at: null,
  decision_note: null,
  approved_level: null,
  adjustment_id: null
});

function Reader() {
  usePageReread();
  return null;
}

function page(initial: LevelReviewDto[]) {
  return (
    <I18nextProvider i18n={createI18n('en')}>
      <Reader />
      <PlayerLevelReviewHistory
        initial={initial}
        nextCursor={{ created_at: '2026-05-01T10:00:00Z', id: 'a' }}
      />
    </I18nextProvider>
  );
}

const rows = () => screen.getAllByRole('listitem').length;

describe('a page without a reader of its own', () => {
  it('is read again, takes the new rows, and keeps the pages added with load more', async () => {
    const first = [review('a', 1)];
    const view = render(page(first));
    await act(async () => rereadMounted());
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);

    view.rerender(page([review('b', 2), review('a', 1)]));
    expect(rows()).toBe(2);

    mocks.list.mockResolvedValue({ items: [review('c', 3)], next_cursor: null });
    await userEvent.click(screen.getByRole('button', { name: /more/i }));
    expect(rows()).toBe(3);
    expect(isPageRereadHeld()).toBe(true);
    await act(async () => rereadMounted());
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    expect(rows()).toBe(3);

    view.unmount();
    expect(isPageRereadHeld()).toBe(false);
  });
});
