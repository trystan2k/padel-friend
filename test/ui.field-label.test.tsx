// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FieldLabel } from '../src/components/ui/FieldLabel/FieldLabel';

afterEach(cleanup);

describe('FieldLabel', () => {
  it('names a fieldset by the label and describes it by the note', () => {
    render(
      <fieldset aria-describedby="note">
        <FieldLabel as="legend" note="Friday 1 January" noteId="note">
          Day
        </FieldLabel>
      </fieldset>
    );
    const group = screen.getByRole('group', { name: 'Day' });
    expect(document.getElementById(group.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Friday 1 January'
    );
  });

  it('names a group through its id', () => {
    render(
      <div role="radiogroup" aria-labelledby="end" aria-describedby="end-note">
        <FieldLabel id="end" note="Optional" noteId="end-note">
          Season end
        </FieldLabel>
      </div>
    );
    expect(screen.getByRole('radiogroup', { name: 'Season end' })).toBeTruthy();
    expect(document.getElementById('end-note')?.textContent).toBe('Optional');
  });
});
