import { Collapsible } from '@base-ui/react/collapsible';
import { TextLink } from '../../components/ui/TextLink/TextLink';
import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { OptionCard } from '../../components/ui/OptionCard/OptionCard';
import { Notice } from '../../components/ui/Notice/Notice';
import { useUpdateGuard } from '../pwa/update-guard';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { Card } from '../../components/ui/Card/Card';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { TextField } from '../../components/ui/TextField/TextField';
import { useHoldPageReread } from '../../lib/page-reread';
import { MAX_LEVEL, MIN_LEVEL } from '../player/rating-config';
import { formatLevel, formatPercentPoints } from '../player/rating-format';
import { RatingError } from '../player/RatingError';
import { LEVEL_REVIEW_EVIDENCE_MAX, LEVEL_REVIEW_TEXT_MAX } from './level-review-contracts';
import { levelReviewErrorCode } from './level-review-errors';
import {
  codePointLength,
  exampleLevel,
  isActiveLevelReview,
  levelReviewErrorKind,
  levelReviewFingerprint,
  validateLevelReviewForm,
  type LevelMode,
  type LevelReviewErrorKind,
  type LevelReviewFormError,
  type LevelReviewFormField,
  type LevelReviewFormValues
} from './level-review-form';
import { listMyLevelReviewRequests, submitLevelReviewRequest } from './level-review.functions';
import { type CurrentLevelLoad } from './level-review-view';
import { levelReviewClubhouse as c } from './level-review-clubhouse.styles';

type Failure = {
  kind: LevelReviewErrorKind | 'offline' | 'unconfirmed';
  existingId?: string | null;
};

const FOCUS_ATTEMPTS = 10;
const EMPTY: LevelReviewFormValues = {
  mode: 'exact',
  exact: '',
  min: '',
  max: '',
  reason: '',
  evidence: ''
};

/**
 * Player level review request form (Pencil frame qWosG). The current level is read-only and
 * server-owned; the player states an exact level or a range, a reason and optional evidence.
 * A submit keeps one command id while its content is unchanged, so a retry after a lost
 * response can never create a second request, and success is only claimed once the server
 * answers with the stored request.
 */
export function PlayerLevelReviewRequest({
  current,
  onSubmitted,
  onRetryCurrent
}: {
  current: CurrentLevelLoad;
  onSubmitted: (requestId: string) => void;
  onRetryCurrent: () => void;
}) {
  const { t, i18n } = useTranslation();
  useHoldPageReread();
  const locale = i18n.language;
  const id = useId();
  const [values, setValues] = useState<LevelReviewFormValues>(EMPTY);
  const [errors, setErrors] = useState<LevelReviewFormError[]>([]);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'pending' | 'done'>('idle');
  const [failure, setFailure] = useState<Failure | null>(null);
  useUpdateGuard(
    phase !== 'done' && (phase === 'pending' || JSON.stringify(values) !== JSON.stringify(EMPTY))
  );
  const [focusRequest, setFocusRequest] = useState<{ field: LevelReviewFormField } | null>(null);
  const inFlight = useRef(false);
  const command = useRef<{ fingerprint: string; id: string } | null>(null);
  const fieldId = (field: LevelReviewFormField) => `${id}-${field}`;

  // The target may only become focusable a frame after the evidence section opens, so retry.
  useEffect(() => {
    if (!focusRequest) return undefined;
    let frame = 0;
    let attempts = 0;
    const focus = () => {
      const target = document.getElementById(`${id}-${focusRequest.field}`);
      target?.focus();
      if ((target && document.activeElement === target) || ++attempts > FOCUS_ATTEMPTS) {
        setFocusRequest(null);
        return;
      }
      frame = requestAnimationFrame(focus);
    };
    focus();
    return () => cancelAnimationFrame(frame);
  }, [focusRequest, id]);

  const level = (value: number) => formatLevel(value, locale);
  const example = exampleLevel(locale);
  const bounds = { min: level(MIN_LEVEL), max: level(MAX_LEVEL) };
  const levelHelper = t('levelReview.request.levelHelper', { ...bounds, example });

  function errorFor(field: LevelReviewFormField): string | undefined {
    const found = errors.find((error) => error.field === field);
    if (!found) return undefined;
    const interpolation =
      found.key === 'reasonTooLong'
        ? { max: LEVEL_REVIEW_TEXT_MAX }
        : found.key === 'evidenceTooLong'
          ? { max: LEVEL_REVIEW_EVIDENCE_MAX }
          : { ...bounds, example };
    return t(`levelReview.validation.${found.key}`, interpolation);
  }

  function change(field: LevelReviewFormField | 'mode', value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) =>
      field === 'mode' ? [] : previous.filter((error) => error.field !== field)
    );
  }

  async function findActiveRequest(): Promise<string | null> {
    try {
      const page = await listMyLevelReviewRequests({ data: { limit: 5 } });
      return page.items.find((item) => isActiveLevelReview(item.status))?.id ?? null;
    } catch {
      return null;
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || phase === 'done') return;
    const result = validateLevelReviewForm(values, locale);
    if (!result.ok) {
      setErrors(result.errors);
      setFailure(null);
      const first = result.errors[0];
      if (first) {
        if (first.field === 'evidence') setEvidenceOpen(true);
        setFocusRequest({ field: first.field });
      }
      return;
    }
    setErrors([]);
    setFailure(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setFailure({ kind: 'offline' });
      return;
    }
    const fingerprint = levelReviewFingerprint(result.input);
    if (command.current?.fingerprint !== fingerprint)
      command.current = { fingerprint, id: crypto.randomUUID() };
    inFlight.current = true;
    setPhase('pending');
    try {
      const response = await submitLevelReviewRequest({
        data: { command_id: command.current.id, ...result.input }
      });
      setPhase('done');
      onSubmitted(response.request.id);
    } catch (cause) {
      const kind = levelReviewErrorKind(levelReviewErrorCode(cause));
      setPhase('idle');
      if (kind === 'duplicate') {
        setFailure({ kind, existingId: await findActiveRequest() });
      } else if (kind === 'unavailable') {
        // The write may or may not have happened: keep the command id so a retry is safe.
        setFailure({
          kind: 'unconfirmed'
        });
      } else {
        if (kind === 'conflict') command.current = null;
        setFailure({ kind });
      }
    } finally {
      inFlight.current = false;
    }
  }

  const reasonCount = codePointLength(values.reason);
  const evidenceCount = codePointLength(values.evidence);

  return (
    <main data-route-chrome="navigation" {...stylex.props(c.page)}>
      <TopBar
        xstyle={c.barFrame}
        title={t('levelReview.request.title')}
        back={{ to: '/me', label: t('levelReview.request.backLabel') }}
      />
      {current.status === 'ok' && current.current && (
        <p {...stylex.props(c.body)}>{t('levelReview.request.intro')}</p>
      )}
      {current.status === 'error' && (
        <Card xstyle={c.card}>
          <RatingError
            code={current.code}
            onRetry={onRetryCurrent}
            returnPath="/level-reviews/new"
          />
        </Card>
      )}
      {current.status === 'ok' && !current.current && (
        <Notice tone="error" role="alert">
          {t('levelReview.request.unavailable')}
        </Notice>
      )}
      {current.status === 'ok' && current.current && (
        <form noValidate onSubmit={(event) => void submit(event)} {...stylex.props(c.form)}>
          <section aria-labelledby={`${id}-current`}>
            <Card xstyle={c.card}>
              <div {...stylex.props(c.levelRow)}>
                <h2 id={`${id}-current`} {...stylex.props(c.meta)}>
                  {t('levelReview.request.currentLabel')}
                </h2>
                <p {...stylex.props(c.value)}>
                  {t('levelReview.request.currentValue', {
                    level: level(current.current.display_level),
                    reliability: formatPercentPoints(current.current.reliability_percent, locale)
                  })}
                </p>
              </div>
              <p {...stylex.props(c.meta)}>{t('levelReview.request.currentHelper')}</p>
            </Card>
          </section>
          <fieldset {...stylex.props(c.fieldset)}>
            <legend id={`${id}-mode`} {...stylex.props(c.legend)}>
              {t('levelReview.request.modeLegend')}
            </legend>
            <RadioGroup
              aria-labelledby={`${id}-mode`}
              name={`${id}-mode`}
              value={values.mode}
              disabled={phase !== 'idle'}
              onValueChange={(next) => change('mode', next)}
              {...stylex.props(c.modes)}
            >
              {(['exact', 'range'] as const satisfies readonly LevelMode[]).map((mode) => (
                <OptionCard
                  key={mode}
                  value={mode}
                  title={t(
                    mode === 'exact'
                      ? 'levelReview.request.modeExact'
                      : 'levelReview.request.modeRange'
                  )}
                  xstyle={c.mode}
                />
              ))}
            </RadioGroup>
            <div {...stylex.props(c.levelFields)}>
              {values.mode === 'exact' ? (
                <TextField
                  id={fieldId('exact')}
                  label={t('levelReview.request.levelExact')}
                  helper={levelHelper}
                  error={errorFor('exact')}
                  value={values.exact}
                  inputMode="decimal"
                  autoComplete="off"
                  disabled={phase !== 'idle'}
                  onChange={(event) => change('exact', event.target.value)}
                />
              ) : (
                <>
                  <TextField
                    id={fieldId('min')}
                    label={t('levelReview.request.levelMin')}
                    helper={levelHelper}
                    error={errorFor('min')}
                    value={values.min}
                    inputMode="decimal"
                    autoComplete="off"
                    disabled={phase !== 'idle'}
                    onChange={(event) => change('min', event.target.value)}
                  />
                  <TextField
                    id={fieldId('max')}
                    label={t('levelReview.request.levelMax')}
                    helper={levelHelper}
                    error={errorFor('max')}
                    value={values.max}
                    inputMode="decimal"
                    autoComplete="off"
                    disabled={phase !== 'idle'}
                    onChange={(event) => change('max', event.target.value)}
                  />
                </>
              )}
            </div>
          </fieldset>
          <TextField
            id={fieldId('reason')}
            label={t('levelReview.request.reasonLabel')}
            helper={t('levelReview.request.reasonHelper', {
              count: reasonCount,
              max: LEVEL_REVIEW_TEXT_MAX
            })}
            error={errorFor('reason')}
            placeholder={t('levelReview.request.reasonPlaceholder')}
            value={values.reason}
            disabled={phase !== 'idle'}
            onChange={(event) => change('reason', event.target.value)}
            render={<textarea rows={5} />}
            xstyle={c.textarea}
          />
          <Collapsible.Root open={evidenceOpen} onOpenChange={setEvidenceOpen}>
            <Collapsible.Trigger {...stylex.props(c.disclosureTrigger)}>
              <span aria-hidden="true">{evidenceOpen ? '−' : '+'}</span>
              <span>
                {t(
                  evidenceOpen
                    ? 'levelReview.request.evidenceHide'
                    : 'levelReview.request.evidenceShow'
                )}
              </span>
            </Collapsible.Trigger>
            <Collapsible.Panel {...stylex.props(c.disclosurePanel)}>
              <TextField
                id={fieldId('evidence')}
                label={t('levelReview.request.evidenceLabel')}
                helper={t('levelReview.request.evidenceHelper', {
                  count: evidenceCount,
                  max: LEVEL_REVIEW_EVIDENCE_MAX
                })}
                error={errorFor('evidence')}
                value={values.evidence}
                disabled={phase !== 'idle'}
                onChange={(event) => change('evidence', event.target.value)}
                render={<textarea rows={4} />}
                xstyle={c.textarea}
              />
            </Collapsible.Panel>
          </Collapsible.Root>
          <p {...stylex.props(c.meta)}>{t('levelReview.request.forwardOnly')}</p>
          <output aria-live="polite" {...stylex.props(phase === 'idle' && c.srOnly)}>
            {phase !== 'idle' && (
              <Notice tone={phase === 'done' ? 'success' : 'neutral'}>
                {phase === 'done'
                  ? t('levelReview.request.submitted')
                  : t('levelReview.request.submitting')}
              </Notice>
            )}
          </output>
          {failure && (
            <Notice
              tone="error"
              role="alert"
              action={
                <div {...stylex.props(c.actions)}>
                  {failure.kind === 'duplicate' && failure.existingId && (
                    <TextLink
                      to="/level-reviews/$requestId"
                      params={{ requestId: failure.existingId }}
                    >
                      {t('levelReview.errors.viewActive')}
                    </TextLink>
                  )}
                  {failure.kind === 'unconfirmed' && (
                    <TextLink to="/level-reviews">{t('levelReview.errors.checkRequests')}</TextLink>
                  )}
                  {failure.kind === 'unauthenticated' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => window.location.assign('/login?next=%2Flevel-reviews%2Fnew')}
                    >
                      {t('signIn')}
                    </Button>
                  )}
                </div>
              }
            >
              {t(`levelReview.errors.${failure.kind}`)}
            </Notice>
          )}
          <Button type="submit" busy={phase === 'pending'} disabled={phase === 'done'}>
            {t(
              phase === 'pending' ? 'levelReview.request.submitting' : 'levelReview.request.submit'
            )}
          </Button>
        </form>
      )}
    </main>
  );
}
