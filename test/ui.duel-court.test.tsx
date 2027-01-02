/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DuelCourt } from '../src/components/ui/DuelCourt/DuelCourt';

afterEach(cleanup);

describe('DuelCourt', () => {
  it('draws both players, their wins and the draws, and reads only the sentence', () => {
    const { container } = render(
      <DuelCourt
        sides={[
          { label: 'You', name: 'Thiago Ramos', wins: '8' },
          { label: 'Pedro', name: 'Pedro López', wins: '4' }
        ]}
        draws="1 draw"
        spokenText="You 8 wins, Pedro 4 wins, 1 draw"
      />
    );
    const drawing = container.querySelector('[aria-hidden="true"]')!;
    expect(drawing.textContent).toBe('TR8YouPL4Pedro1 draw');
    const sentence = screen.getByText('You 8 wins, Pedro 4 wins, 1 draw');
    expect(drawing.contains(sentence)).toBe(false);
  });

  it('holds a claimed place without wins or draws and says nothing', () => {
    const { container } = render(
      <DuelCourt
        sides={[
          { label: 'You', claim: true },
          { label: 'Sofía', name: 'Sofía Martín' }
        ]}
      />
    );
    const card = container.firstElementChild!;
    expect(card.children).toHaveLength(1);
    expect(card.firstElementChild!.getAttribute('aria-hidden')).toBe('true');
    expect(card.textContent).toBe('YouSMSofía');
    expect(card.querySelector('svg')).not.toBeNull();
  });

  it('highlights no side in a duel between two others', () => {
    const sides = [
      { label: 'Ana', name: 'Ana', wins: '3' },
      { label: 'Pedro', name: 'Pedro', wins: '2' }
    ] as const;
    const { rerender } = render(<DuelCourt sides={sides} />);
    const left = screen.getByText('3').className;
    expect(left).not.toBe(screen.getByText('2').className);
    rerender(<DuelCourt sides={sides} highlight={false} />);
    expect(screen.getByText('3').className).toBe(screen.getByText('2').className);
  });
});
