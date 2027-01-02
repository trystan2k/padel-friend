/** @vitest-environment jsdom */
import { createMemoryHistory, createRouter } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { routeTree } from '../src/routeTree.gen';

describe('onboarding community route', () => {
  it('drops the values of the address it does not take, instead of passing them on', () => {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/'] })
    });
    const match = router
      .matchRoutes('/onboarding/community', { q: 123, view: 'admin', next: undefined })
      .at(-1);
    expect(match?.search).toEqual({});
    expect(Object.values(match?.search ?? {}).filter((value) => value !== undefined)).toEqual([]);
  });
});

describe('community find route', () => {
  it('wins over the route of one community', () => {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/'] })
    });
    const leaf = (pathname: string) => router.matchRoutes(pathname, {}).at(-1)?.routeId;
    expect(leaf('/community/find')).toBe('/_protected/community/find');
    expect(leaf('/community/11111111-1111-4111-8111-111111111111')).toBe(
      '/_protected/community/$communityId/'
    );
  });
});
