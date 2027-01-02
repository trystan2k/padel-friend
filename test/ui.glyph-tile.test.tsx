// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GlyphTile } from '../src/components/ui/GlyphTile/GlyphTile';

afterEach(cleanup);

describe('GlyphTile', () => {
  it('hides a text glyph from assistive technology', () => {
    render(<GlyphTile>P</GlyphTile>);
    expect(screen.getByText('P').getAttribute('aria-hidden')).toBe('true');
  });

  it('gives the xl size and the red tone their own styles', () => {
    const { container } = render(
      <>
        <GlyphTile icon="bell-off" />
        <GlyphTile size="xl" icon="bell-off" />
        <GlyphTile tone="red" icon="bell-off" />
      </>
    );
    const [base, xl, red] = [...container.children].map((node) => node.className);
    expect(xl).not.toBe(base);
    expect(red).not.toBe(base);
  });

  it('tints the solid green tile apart from the soft one', () => {
    const { container } = render(
      <>
        <GlyphTile tone="green">N</GlyphTile>
        <GlyphTile tone="greenSolid">N</GlyphTile>
      </>
    );
    const [soft, solid] = [...container.children].map((node) => node.className);
    expect(solid).not.toBe(soft);
  });

  it('draws a named icon inside the hidden tile', () => {
    const { container } = render(<GlyphTile size="lg" tone="green" icon="trophy" />);
    expect(container.querySelector('svg')?.closest('span[aria-hidden="true"]')).not.toBeNull();
  });
});
