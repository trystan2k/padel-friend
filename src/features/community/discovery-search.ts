/** The search text of an address, or undefined when the database would not take it. */
export function readSearchText(value: unknown): string | undefined {
  const q = typeof value === 'string' ? value.trim() : '';
  return q &&
    Array.from(q).length <= 80 &&
    !Array.from(q).some((char) => char.charCodeAt(0) === 0 || /^[\uD800-\uDFFF]$/u.test(char))
    ? q
    : undefined;
}
