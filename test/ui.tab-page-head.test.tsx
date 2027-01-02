// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TabPageHead } from '../src/components/ui/TabPageHead/TabPageHead';

afterEach(cleanup);

describe('TabPageHead', () => {
  it('shows the title, the switcher and the views', () => {
    render(
      <TabPageHead title="Matches" switcher={<button type="button">Club</button>}>
        <nav>Views</nav>
      </TabPageHead>
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Matches' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Club' })).toBeTruthy();
    expect(screen.getByRole('navigation')).toBeTruthy();
  });

  it('makes the community name a heading with the switcher inside it', () => {
    render(
      <TabPageHead
        variant="community"
        title="Northside Padel"
        switcher={<button type="button">Northside Padel, switch community</button>}
      >
        <nav>Views</nav>
      </TabPageHead>
    );
    const heading = screen.getByRole('heading', { level: 1, name: 'Northside Padel' });
    expect(heading.contains(screen.getByRole('button'))).toBe(true);
    expect(heading.querySelector('div')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('is plain text without a switcher', () => {
    render(
      <TabPageHead variant="community" title="Northside Padel">
        <nav>Views</nav>
      </TabPageHead>
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Northside Padel' })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  // StyleX writes class names here, not styles: the height is proven in the browser.
  it('keeps the switcher height on the title row only when there is a switcher', () => {
    const row = () => screen.getByRole('heading', { level: 1 }).parentElement!.className;
    const { rerender } = render(
      <TabPageHead title="Community">
        <nav>Views</nav>
      </TabPageHead>
    );
    const alone = row();
    rerender(
      <TabPageHead title="Community" switcher={<button type="button">Club</button>}>
        <nav>Views</nav>
      </TabPageHead>
    );
    expect(row()).not.toBe(alone);
  });
});
