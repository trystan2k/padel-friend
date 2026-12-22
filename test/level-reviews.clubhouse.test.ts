import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const source = (name: string) => read(`../src/features/level-reviews/${name}`).toString('utf8');
const sentenceCase = (copy: string) => copy === copy.charAt(0).toUpperCase() + copy.slice(1);
const D1_PAGES = [
  'PlayerLevelReviewHistory.tsx',
  'PlatformLevelReviewQueue.tsx',
  'PlatformLevelReviewDetail.tsx'
];
const SHARED_STYLE_PAGES = ['LevelReviewStates.tsx'];

describe('level review Clubhouse implementation', () => {
  it('keeps the shared loading and error states off the Clubhouse-only styles', () => {
    for (const file of SHARED_STYLE_PAGES) {
      const text = source(file);
      expect(text).not.toContain('level-review-clubhouse.styles');
      expect(text).not.toContain('LevelReviewBackLink');
    }
  });

  it('uses the Clubhouse styles and the 48px back link on every framed page', () => {
    for (const file of [
      'PlayerLevelReviewRequest.tsx',
      'PlayerLevelReviewStatus.tsx',
      ...D1_PAGES
    ]) {
      const text = source(file);
      expect(text).toContain('level-review-clubhouse.styles');
      expect(text).not.toContain("from './level-review.styles'");
    }
    // The shared TopBar (48px back target) replaced the page-local back link (F38).
    for (const file of [...D1_PAGES, 'PlayerLevelReviewRequest.tsx', 'PlayerLevelReviewStatus.tsx'])
      expect(source(file)).toContain('<TopBar');
  });
});

describe('level review link destinations', () => {
  it('no level review surface links to the dashboard any more', () => {
    for (const file of [
      ...D1_PAGES,
      ...SHARED_STYLE_PAGES,
      'PlayerLevelReviewRequest.tsx',
      'PlayerLevelReviewStatus.tsx'
    ])
      expect(source(file)).not.toContain('/dashboard');
  });

  it('points the profile back links at /me and the status back link at the request list', () => {
    expect(source('PlayerLevelReviewRequest.tsx')).toContain("back={{ to: '/me'");
    expect(source('PlayerLevelReviewHistory.tsx')).toContain("to: '/me'");
    expect(source('LevelReviewStates.tsx')).toContain("backTo = '/me'");
    expect(source('PlayerLevelReviewStatus.tsx')).toContain("back={{ to: '/level-reviews'");
    expect(source('PlayerLevelReviewStatus.tsx')).toContain('<TextLink to="/me"');
  });
});

describe('level review Clubhouse copy', () => {
  const levelReviewCopy = (locale: string) =>
    JSON.parse(
      readFileSync(new URL(`../src/locales/${locale}/translation.json`, import.meta.url), 'utf8')
    ).levelReview;

  it.each(['en', 'pt-BR', 'es'])('keeps the frame-mapped copy sentence-case in %s', (locale) => {
    const copy = levelReviewCopy(locale);
    for (const value of [
      copy.request.intro,
      copy.request.forwardOnly,
      copy.detail.timelineWaiting,
      copy.detail.timelineDecision,
      copy.detail.timelineNotify,
      copy.detail.ifApprovedTitle,
      copy.detail.ifApprovedBody,
      copy.detail.ifRejectedTitle,
      copy.detail.ifRejectedBody
    ]) {
      expect(sentenceCase(value)).toBe(true);
      expect(value).not.toBe(value.toUpperCase());
    }
    expect(copy.detail.summary).toContain('{{from}}');
    expect(copy.detail.summary).toContain('{{to}}');
    expect(copy.detail.summary).toContain('{{id}}');
  });

  it.each(['en', 'pt-BR', 'es'])('has no invented SLA or sample request id in %s', (locale) => {
    const text = JSON.stringify(levelReviewCopy(locale));
    expect(text).not.toMatch(/LR-\d/);
    expect(text).not.toMatch(/2[–-]3/);
  });

  it.each(['en', 'pt-BR', 'es'])('drops the replaced context keys in %s', (locale) => {
    const copy = levelReviewCopy(locale);
    expect(copy.request.context).toBeUndefined();
    expect(copy.detail.context).toBeUndefined();
  });
});
