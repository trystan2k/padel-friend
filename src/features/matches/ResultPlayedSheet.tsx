import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { useId, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../../components/ui/BottomSheet/BottomSheet';
import { Button } from '../../components/ui/Button/Button';
import { RadioChip } from '../../components/ui/Chip/RadioChip';
import { TextField } from '../../components/ui/TextField/TextField';
import { resultOffsetLabel, resultPlayedOffsets } from './match-result-form';
import { recordResultStyles as s } from './record-match-result.styles';
import type { PlayedFacts } from './use-record-result';

/** Frames sutFE and AqK5W: when and where the match was played. Nothing changes until "Save". */
export function ResultPlayedSheet({
  open,
  onClose,
  value,
  onSave,
  timezone,
  refused,
  returnFocus
}: {
  open: boolean;
  onClose: () => void;
  value: PlayedFacts;
  onSave: (value: PlayedFacts) => void;
  timezone: string;
  /** The server's refusal of the saved time or court. */
  refused: { field: 'time' | 'court'; message: string } | null;
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const offsetLabelId = useId();
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<'invalidPlayedAt' | 'futurePlayedAt' | null>(null);
  const offsets = resultPlayedOffsets(draft.date, draft.time, timezone);
  function change(next: Partial<PlayedFacts>) {
    setDraft((current) => ({ ...current, ...next }));
    setError(null);
  }
  function save() {
    const offset =
      offsets.length === 1
        ? offsets[0]
        : offsets.find((candidate) => String(candidate) === draft.offset);
    if (offset === undefined) return setError('invalidPlayedAt');
    const instant = Date.parse(`${draft.date}T${draft.time}:00Z`) - offset * 1000;
    if (instant > Date.now()) return setError('futurePlayedAt');
    onSave(draft);
    onClose();
  }
  const timeError = error
    ? t(`matches.results.errors.${error}`)
    : refused?.field === 'time'
      ? refused.message
      : undefined;
  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t('matches.results.entry.timeCourtTitle')}
      description={t('matches.results.entry.timeCourtDescription')}
      returnFocus={returnFocus}
      actions={
        <>
          <Button onClick={save}>{t('matches.results.entry.save')}</Button>
          <Button variant="secondary" size="md" onClick={onClose}>
            {t('matches.results.reject.cancel')}
          </Button>
        </>
      }
    >
      <TextField
        label={t('matches.results.playedAt', { timezone })}
        type="datetime-local"
        value={draft.date && draft.time ? `${draft.date}T${draft.time}` : ''}
        error={timeError}
        onChange={(event) => {
          const [date = '', time = ''] = event.target.value.split('T');
          change({ date, time: time.slice(0, 5), offset: '' });
        }}
      />
      {offsets.length > 1 && (
        <div {...stylex.props(s.offsets)}>
          <span id={offsetLabelId} {...stylex.props(s.offsetLabel)}>
            {t('matches.results.playedAtOffset')}
          </span>
          <RadioGroup
            aria-labelledby={offsetLabelId}
            value={draft.offset}
            onValueChange={(offset: string) => change({ offset })}
            {...stylex.props(s.offsetChips)}
          >
            {offsets.map((offset) => (
              <RadioChip key={offset} value={String(offset)}>
                {resultOffsetLabel(offset)}
              </RadioChip>
            ))}
          </RadioGroup>
        </div>
      )}
      <TextField
        label={t('matches.results.court')}
        helper={t('matches.results.entry.courtHint')}
        error={refused?.field === 'court' ? refused.message : undefined}
        maxLength={100}
        value={draft.court}
        onChange={(event) => change({ court: event.target.value })}
      />
    </BottomSheet>
  );
}
