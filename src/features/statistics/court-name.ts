import type { TFunction } from 'i18next';

/**
 * The court as typed, such as "Court 2", so it is named once. Only a bare number or letter gets
 * the word for "court" in front of it.
 */
export function courtName(label: string, t: TFunction): string {
  return /^(\d+|\p{L})$/u.test(label) ? t('statistics.detail.summary.court', { label }) : label;
}
