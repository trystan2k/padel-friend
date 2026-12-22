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

  it('draws a named icon inside the hidden tile', () => {
    const { container } = render(<GlyphTile size="lg" tone="green" icon="trophy" />);
    expect(container.querySelector('svg')?.closest('span[aria-hidden="true"]')).not.toBeNull();
  });
});
