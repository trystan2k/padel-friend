/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createElement, createRef } from 'react';
import { Card } from '../src/components/ui/Card/Card';

afterEach(cleanup);

describe('Card', () => {
  it('renders children inside a div container', () => {
    render(createElement(Card, null, createElement('h1', null, 'Welcome')));

    const heading = screen.getByRole('heading', { name: 'Welcome' });
    expect(heading.closest('div')).not.toBeNull();
  });

  it('forwards native div props like aria labels', () => {
    render(createElement(Card, { 'aria-label': 'Player card' }, 'Body'));

    expect(screen.getByLabelText('Player card').textContent).toBe('Body');
  });

  it('keeps the semantics, ref, class and style of a rendered element', () => {
    const ref = createRef<HTMLDivElement>();
    render(
      createElement(
        Card,
        {
          render: createElement('article'),
          ref,
          className: 'consumer-card',
          style: { backgroundColor: 'rebeccapurple' },
          'aria-label': 'Group 1'
        },
        'Body'
      )
    );

    const card = screen.getByRole('article', { name: 'Group 1' });
    expect(ref.current).toBe(card);
    expect(card.classList.contains('consumer-card')).toBe(true);
    expect(card.classList.length).toBeGreaterThan(1);
    expect(card.style.backgroundColor).toBe('rebeccapurple');
  });
});
