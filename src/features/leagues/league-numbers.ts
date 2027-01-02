/** "+13", "0", "−4": a signed set difference, with a real minus sign instead of a hyphen. */
export function formatSetDifference(locale: string, value: number): string {
  return new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' })
    .formatToParts(value)
    .map((part) => (part.type === 'minusSign' ? '\u2212' : part.value))
    .join('');
}
