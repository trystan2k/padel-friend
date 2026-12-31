import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { useId, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../../components/ui/BottomSheet/BottomSheet';
import { Button } from '../../components/ui/Button/Button';
import { RadioChip } from '../../components/ui/Chip/RadioChip';
import { Notice } from '../../components/ui/Notice/Notice';
import { TextAreaField } from '../../components/ui/TextField/TextAreaField';
import { useUpdateGuard } from '../pwa/update-guard';
import type { ResultRejectionReason } from './match-result-model';
import { matchResultDisputeStyles as s } from './match-result-dispute.styles';
import { disputeReasonKey, singleLine, type pendingStakes } from './result-rules';

// The order of the frame. The outcome follows from the sets, so "Score" covers
// `CLASSIFICATION_INCORRECT`: old disputes keep the code and its text.
const OFFERED = [
  'SCORE_INCORRECT',
  'TEAMS_INCORRECT',
  'PLAYERS_INCORRECT',
  'GROUP_ASSIGNMENT_INCORRECT',
  'MATCH_TYPE_INCORRECT',
  'MATCH_DID_NOT_HAPPEN',
  'OTHER'
] as const satisfies readonly ResultRejectionReason[];

const NOTE_LIMIT = 500;

/** Frame H6VcqC: the main problem, a note, and what a dispute does. */
export function MatchResultRejectDialog({
  score,
  submitterName,
  stakes,
  notice,
  triggerRef,
  fallbackFocusRef,
  pending,
  feedbackMessage,
  onClose,
  onSubmit
}: {
  /** The games as the viewer reads them: "6–4, 4–6". */
  score: string;
  submitterName: string;
  stakes: ReturnType<typeof pendingStakes>;
  /** What the dispute stops, when it is not the result itself. */
  notice?: string;
  triggerRef: RefObject<HTMLButtonElement | null>;
  fallbackFocusRef: RefObject<HTMLElement | null>;
  pending: boolean;
  feedbackMessage: string | null;
  onClose: () => void;
  onSubmit: (reasonCode: ResultRejectionReason, reasonNote: string | null) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const reasonsRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [reasonCode, setReasonCode] = useState<ResultRejectionReason | null>(null);
  const [note, setNote] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const [noteError, setNoteError] = useState<'required' | 'tooLong' | null>(null);
  const noteNeeded = reasonCode === 'OTHER';

  useUpdateGuard(pending || note.length > 0 || reasonCode !== null);

  async function submit() {
    if (reasonCode === null) {
      setReasonError(true);
      reasonsRef.current?.querySelector<HTMLElement>('[role="radio"]')?.focus();
      return;
    }
    const line = singleLine(note);
    const problem = line.length > NOTE_LIMIT ? 'tooLong' : noteNeeded && !line ? 'required' : null;
    if (problem) {
      setNoteError(problem);
      noteRef.current?.focus();
      return;
    }
    if (await onSubmit(reasonCode, line || null)) onClose();
  }

  return (
    <BottomSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('matches.results.dispute.title')}
      description={t('matches.results.dispute.description', { score, name: submitterName })}
      busy={pending}
      returnFocus={triggerRef}
      fallbackFocus={fallbackFocusRef}
      actions={
        <>
          <Button busy={pending} focusableWhenDisabled onClick={() => void submit()}>
            {t(pending ? 'matches.results.reject.submitting' : 'matches.results.dispute.send')}
          </Button>
          <Button variant="secondary" busy={pending} focusableWhenDisabled onClick={onClose}>
            {t('matches.results.reject.cancel')}
          </Button>
        </>
      }
    >
      <RadioGroup
        ref={reasonsRef}
        aria-label={t('matches.results.dispute.title')}
        aria-describedby={reasonError ? `${id}-reason-error` : undefined}
        disabled={pending}
        value={reasonCode}
        onValueChange={(value) => {
          setReasonCode(value);
          setReasonError(false);
          setNoteError(null);
        }}
        {...stylex.props(s.reasons)}
      >
        {OFFERED.map((reason) => (
          <RadioChip key={reason} value={reason}>
            {t(`matches.results.dispute.options.${disputeReasonKey(reason)}`)}
          </RadioChip>
        ))}
      </RadioGroup>
      {reasonError && (
        <p id={`${id}-reason-error`} role="alert" {...stylex.props(s.error)}>
          {t('matches.results.reject.reasonRequired')}
        </p>
      )}
      <TextAreaField
        textareaRef={noteRef}
        label={t(
          `matches.results.dispute.${reasonCode === 'SCORE_INCORRECT' ? 'scoreQuestion' : 'noteQuestion'}`
        )}
        helper={t(`matches.results.dispute.${noteNeeded ? 'noteRequired' : 'noteOptional'}`)}
        error={
          noteError &&
          t(`matches.results.reject.note${noteError === 'required' ? 'Required' : 'TooLong'}`)
        }
        value={note}
        maxLength={NOTE_LIMIT}
        required={noteNeeded}
        disabled={pending}
        onValueChange={(value) => {
          setNote(value);
          setNoteError(null);
        }}
      />
      {feedbackMessage && (
        <Notice tone="error" role="alert">
          {feedbackMessage}
        </Notice>
      )}
      <Notice tone="neutral">
        {notice ?? t(`matches.results.dispute.${stakes ? 'pauses' : 'pausesFriendly'}`)}
      </Notice>
    </BottomSheet>
  );
}
