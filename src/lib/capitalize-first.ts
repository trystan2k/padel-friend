/** Capitalizes a formatted date or relative time that starts a line: es and pt-BR give lowercase. */
export function capitalizeFirst(value: string, locale: string): string {
  return value.charAt(0).toLocaleUpperCase(locale) + value.slice(1);
}
