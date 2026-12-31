import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { RadioChip } from '../../components/ui/Chip/RadioChip';
import { PageHeading } from '../../components/ui/PageHeading/PageHeading';
import { SectionHeader } from '../../components/ui/SectionHeader/SectionHeader';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TextAreaField } from '../../components/ui/TextField/TextAreaField';
import { useUpdateGuard } from '../pwa/update-guard';
import { matchResultDisputeStyles as d } from './match-result-dispute.styles';
import { resultScreenStyles as s } from './match-result-screen.styles';
import { recordResultStyles as r } from './record-match-result.styles';
import {
  RESULT_AMENDMENT_CATEGORIES,
  type ResultAmendmentCategory
} from './result-amendment-model';
import { singleLine } from './result-rules';

const TEXT_LIMIT = 500;

/** Frames adujr and N6dNk: what is wrong with a confirmed result. */
export function ResultCorrectionForm({
  mayEnter,
  pending,
  held = false,
  onSubmit,
  children
}: {
  /** The organizer or a community admin, who enters the right score next. */
  mayEnter: boolean;
  pending: boolean;
  /** A stored command is not on screen yet. */
  held?: boolean;
  onSubmit: (category: ResultAmendmentCategory, reason: string) => void;
  /** The notices and the current result. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();
  const headingId = useId();
  const reasonsRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [category, setCategory] = useState<ResultAmendmentCategory | null>(null);
  const [text, setText] = useState('');
  const [categoryError, setCategoryError] = useState(false);
  const [textError, setTextError] = useState<'required' | 'tooLong' | null>(null);
  useUpdateGuard(pending || text.length > 0 || category !== null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const line = singleLine(text);
    const problem = !line ? 'required' : line.length > TEXT_LIMIT ? 'tooLong' : null;
    setTextError(problem);
    if (category === null) {
      setCategoryError(true);
      reasonsRef.current?.querySelector<HTMLElement>('[role="radio"]')?.focus();
      return;
    }
    if (problem) {
      textRef.current?.focus();
      return;
    }
    onSubmit(category, line);
  }

  return (
    <form noValidate {...stylex.props(r.form)} onSubmit={submit}>
      <div {...stylex.props(s.content)}>
        <PageHeading
          title={t('matches.corrections.page.heading')}
          body={t('matches.corrections.page.staysValid')}
        />
        {children}
        <section aria-labelledby={headingId} {...stylex.props(s.section)}>
          <SectionHeader title={t('matches.corrections.page.question')} level={2} id={headingId} />
          <RadioGroup
            ref={reasonsRef}
            aria-labelledby={headingId}
            aria-describedby={categoryError ? `${id}-category-error` : undefined}
            disabled={pending}
            value={category}
            onValueChange={(value) => {
              setCategory(value);
              setCategoryError(false);
            }}
            {...stylex.props(d.reasons)}
          >
            {RESULT_AMENDMENT_CATEGORIES.map((value) => (
              <RadioChip key={value} value={value}>
                {t(`matches.corrections.page.categories.${value}`)}
              </RadioChip>
            ))}
          </RadioGroup>
          {categoryError && (
            <p id={`${id}-category-error`} role="alert" {...stylex.props(d.error)}>
              {t('matches.corrections.page.categoryRequired')}
            </p>
          )}
        </section>
        <TextAreaField
          textareaRef={textRef}
          label={
            category === null || category === 'SCORE'
              ? t('matches.corrections.page.scoreQuestion')
              : t('matches.results.dispute.noteQuestion')
          }
          helper={t('matches.corrections.page.textHint')}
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
      </div>
      <StickyActions
        as="footer"
        helper={t(`matches.corrections.page.${mayEnter ? 'nextYou' : 'nextOther'}`)}
      >
        <Button type="submit" busy={pending || held} focusableWhenDisabled>
          {pending
            ? t('matches.corrections.dialog.submitting')
            : t('matches.corrections.request.submit')}
        </Button>
      </StickyActions>
    </form>
  );
}
