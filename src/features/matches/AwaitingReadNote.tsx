import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

// The notes on screen, oldest first: only the first speaks, so it is shown and announced once.
let notes: symbol[] = [];
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setNotes(next: symbol[]) {
  notes = next;
  for (const listener of listeners) listener();
}

/** Says why the actions are held while the match is read again. */
export function AwaitingReadNote() {
  const { t } = useTranslation();
  const [note] = useState(() => Symbol());
  useEffect(() => {
    setNotes([...notes, note]);
    return () => setNotes(notes.filter((other) => other !== note));
  }, [note]);
  const speaks = useSyncExternalStore(
    subscribe,
    () => notes[0] === note,
    () => false
  );
  return speaks ? <output aria-live="polite">{t('loading')}</output> : null;
}
