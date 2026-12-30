/** @vitest-environment jsdom */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatStrip } from '../src/components/ui/StatStrip/StatStrip';

afterEach(cleanup);

const facts = [
  { value: '2.5–5.0', label: 'level' },
  { value: '€8.50', label: 'per player' },
  { value: '22:30', label: 'closes tonight' }
];

describe('StatStrip', () => {
  it.each([1, 2, 3])('pairs each label with its value for %i facts', (count) => {
    const { container } = render(<StatStrip facts={facts.slice(0, count)} />);
    const groups = [...container.querySelectorAll('dl > div')];
    expect(
      groups.map((group) => [...group.children].map((child) => [child.tagName, child.textContent]))
    ).toEqual(
      facts.slice(0, count).map((fact) => [
        ['DT', fact.label],
        ['DD', fact.value]
      ])
    );
  });
});
