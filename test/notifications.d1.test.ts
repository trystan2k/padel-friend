import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../src/locales/en/translation.json';
import es from '../src/locales/es/translation.json';
import ptBr from '../src/locales/pt-BR/translation.json';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const source = (path: string) => read(`../src/features/${path}`).toString('utf8');

describe('D1 implementation stays on the frame structure', () => {
  it('styles the notification detail with the Clubhouse detail styles and keeps the invitation branch', () => {
    const page = source('notifications/NotificationDetailPage.tsx');
    expect(page).toContain("from './notification-detail.styles'");
    expect(page).toContain("from '../community/community-invitation.styles'");
    expect(page).not.toContain('notification-center.styles');
    for (const file of ['NotificationLevelReviewOutcome.tsx', 'NotificationDetailChrome.tsx'])
      expect(source(`notifications/${file}`)).toContain("from './notification-detail.styles'");
  });

  it('styles the history, queue and detail pages with the Clubhouse level review styles', () => {
    for (const file of [
      'PlayerLevelReviewHistory.tsx',
      'PlatformLevelReviewQueue.tsx',
      'PlatformLevelReviewDetail.tsx'
    ]) {
      const text = source(`level-reviews/${file}`);
      expect(text).toContain('level-review-clubhouse.styles');
      expect(text).not.toContain("from './level-review.styles'");
      expect(text).toContain('<TopBar');
    }
  });

  it('keeps the decision flow guards: confirmation dialog, stale preview and offline rejection', () => {
    const text = source('level-reviews/PlatformLevelReviewDetail.tsx');
    expect(text).toContain('AlertDialog.Root');
    expect(text).toContain('LEVEL_REVIEW_STALE_RATING');
    expect(text).toContain('rejectOffline()');
    expect(text).toContain('useUpdateGuard');
  });

  it('uses design tokens only: no literal colors or pixel sizes in the new styles', () => {
    for (const file of [
      'notifications/notification-detail.styles.ts',
      'level-reviews/level-review-clubhouse.styles.ts'
    ]) {
      const text = source(file);
      expect(text).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(text).not.toMatch(/rgba?\(/);
      expect(text).not.toMatch(/:\s*'\d+px'/);
    }
  });
});

describe('D1 copy', () => {
  const locales = [
    ['en', en],
    ['pt-BR', ptBr],
    ['es', es]
  ] as const;

  it.each(locales)('has the new keys and the Deny wording in %s', (_locale, copy) => {
    const lr = copy.levelReview;
    for (const value of [
      copy.notifications.readRow,
      copy.notifications.result.cardTitle,
      copy.notifications.levelReview.cardTitle,
      copy.notifications.levelReview.requestedLabel,
      copy.notifications.levelReview.updatedLabel,
      copy.notifications.levelReview.decidedLabel,
      lr.history.viewRequest,
      lr.admin.requestedRange,
      lr.admin.submittedLabel,
      lr.admin.review,
      lr.admin.submittedLevel,
      lr.adminDecision.confirmApproval,
      lr.adminDecision.confirmDenial,
      lr.adminDecision.levelAfter,
      lr.adminDecision.trailHeading,
      lr.adminDecision.trailSubmitted
    ]) {
      expect(value.length).toBeGreaterThan(2);
      expect(value).toMatch(/^\p{Lu}/u);
    }
    expect(lr.adminDecision.confirmApproval).not.toBe(lr.adminDecision.confirmDenial);
    expect(lr.adminDecision.reject).not.toMatch(/reject|rejeit|rechaz/i);
    expect(lr.status.rejected).not.toMatch(/reject|rejeit|rechaz/i);
  });

  it.each(locales)('has no sample data from the frames in %s', (_locale, copy) => {
    const text = JSON.stringify([copy.notifications, copy.levelReview]);
    expect(text).not.toMatch(/Leo Mart|Mariana Costa|Bruno Silva|Northside|3\.51|3\.76/);
    expect(copy.notifications.levelReview).not.toHaveProperty('previousLabel');
  });

  it('reads Deny, Denied and the frame confirmations in en', () => {
    expect(en.levelReview.adminDecision.reject).toBe('Deny');
    expect(en.levelReview.status.rejected).toBe('Denied');
    expect(en.levelReview.adminDecision.confirmApproval).toBe('Confirm approval');
    expect(en.levelReview.adminDecision.confirmDenial).toBe('Confirm denial');
    expect(en.levelReview.adminDecision.confirmApprove).toBe('Review approval');
    expect(en.levelReview.adminDecision.confirmReject).toBe('Review denial');
  });
});
