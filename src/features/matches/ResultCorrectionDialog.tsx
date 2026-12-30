import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { useId, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from '../../components/ui/BottomSheet/BottomSheet';
import { Button } from '../../components/ui/Button/Button';
import { Notice } from '../../components/ui/Notice/Notice';
import { OptionCard } from '../../components/ui/OptionCard/OptionCard';
import { TextAreaField } from '../../components/ui/TextField/TextAreaField';
import { useUpdateGuard } from '../pwa/update-guard';
import { matchResultDisputeStyles as s } from './match-result-dispute.styles';
import { singleLine } from './result-rules';

const TEXT_LIMIT = 500;

/** The admin's decision on a disputed correction, with its justification. */
export function ResultCorrectionDialog<V extends string>({
  title,
  description,
  decisionLegend,
  decisions,
  fieldLabel,
  submitLabel,
  notice,
  pending,
  feedbackMessage,
  triggerRef,
  fallbackFocusRef,
  onClose,
  onSubmit
}: {
  title: string;
  description: string;
  decisionLegend: string;
  decisions: { value: V; label: string; hint: string }[];
  fieldLabel: string;
  submitLabel: string;
  notice: string;
  pending: boolean;
  feedbackMessage: string | null;
  triggerRef: RefObject<HTMLElement | null>;
  fallbackFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onSubmit: (text: string, decision: V) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const decisionsRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [decision, setDecision] = useState<V | null>(null);
  const [text, setText] = useState('');
  const [decisionError, setDecisionError] = useState(false);
  const [textError, setTextError] = useState<'required' | 'tooLong' | null>(null);

  useUpdateGuard(pending || text.length > 0 || decision !== null);

  async function submit() {
    if (decision === null) {
      setDecisionError(true);
      decisionsRef.current?.querySelector<HTMLElement>('[role="radio"]')?.focus();
      return;
    }
    const line = singleLine(text);
    const problem = !line ? 'required' : line.length > TEXT_LIMIT ? 'tooLong' : null;
    if (problem) {
      setTextError(problem);
      textRef.current?.focus();
      return;
    }
    if (await onSubmit(line, decision)) onClose();
  }

  return (
    <BottomSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={description}
      busy={pending}
      returnFocus={triggerRef}
      fallbackFocus={fallbackFocusRef}
      actions={
        <>
          <Button busy={pending} focusableWhenDisabled onClick={() => void submit()}>
            {pending ? t('matches.corrections.dialog.submitting') : submitLabel}
          </Button>
          <Button variant="secondary" busy={pending} focusableWhenDisabled onClick={onClose}>
            {t('matches.corrections.dialog.cancel')}
          </Button>
        </>
      }
    >
      <RadioGroup
        ref={decisionsRef}
        aria-label={decisionLegend}
        aria-describedby={decisionError ? `${id}-decision-error` : undefined}
        disabled={pending}
        value={decision}
        onValueChange={(value) => {
          setDecision(value);
          setDecisionError(false);
        }}
        {...stylex.props(s.decisions)}
      >
        {decisions.map((option) => (
          <OptionCard
            key={option.value}
            value={option.value}
            title={option.label}
            meta={option.hint}
          />
        ))}
      </RadioGroup>
      {decisionError && (
        <p id={`${id}-decision-error`} role="alert" {...stylex.props(s.error)}>
          {t('matches.corrections.dialog.decisionRequired')}
        </p>
      )}
      <TextAreaField
        tall
        textareaRef={textRef}
        label={fieldLabel}
        helper={t('matches.corrections.dialog.hint')}
        error={textError && t(`matches.corrections.dialog.text.${textError}`)}
        value={text}
        maxLength={TEXT_LIMIT}
        required
        disabled={pending}
        onValueChange={(value) => {
          setText(value);
          setTextError(null);
        }}
      />
      {feedbackMessage && (
        <Notice tone="error" role="alert">
          {feedbackMessage}
        </Notice>
      )}
      <Notice tone="warning">{notice}</Notice>
    </BottomSheet>
  );
}
