// A fixed locale keeps server and browser output identical for hydration.
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

/**
 * Up to two initials, safe for emoji and combined characters. A trailing number is kept, so
 * "Demo Player 5" and "Demo Player 6" stay apart ("P5", "P6").
 */
export function playerInitials(name: string): string {
  const words = name.trim().split(/\s+/u);
  const numbered = words.length > 1 && /^\d+$/u.test(words.at(-1) ?? '');
  return (
    (numbered ? words.slice(-2) : words.slice(0, 2))
      .map((word) => graphemes.segment(word)[Symbol.iterator]().next().value?.segment ?? '')
      .join('')
      // Locale-insensitive casing, for the same reason.
      .toUpperCase()
  );
}
