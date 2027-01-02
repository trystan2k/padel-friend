import { RadioGroup } from '@base-ui/react/radio-group';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button/Button';
import { OptionCard } from '../../components/ui/OptionCard/OptionCard';
import { StickyActions } from '../../components/ui/StickyActions/StickyActions';
import { TextField } from '../../components/ui/TextField/TextField';
import { TopBar } from '../../components/ui/TopBar/TopBar';
import { stripEdgeWhitespace } from '../../lib/edge-whitespace';
import { createCommunity } from './community.functions';
import { ui } from './community-onboarding.styles';
import { isSessionExpired } from './use-community-discovery';

const createLimitErrors: Record<string, string> = {
  COMMUNITY_CREATE_RATE_LIMITED: 'createRateLimited',
  COMMUNITY_OWNED_LIMIT_REACHED: 'createOwnedLimit'
};

type CreateCommunityViewProps = {
  /** The starting name, such as the text the player searched for. */
  initialName?: string;
  /** Names where Back leads, when that is not the list of communities. */
  backLabel?: string;
  onBack: () => void;
  onExpired: () => void;
} & (
  | {
      /** Leaves the view that says the community is ready. */
      onFinish: () => void;
      onCreated?: never;
    }
  | {
      /** Opens the new community straight away. */
      onCreated: (communityId: string) => void;
      onFinish?: never;
    }
);

export function CreateCommunityView({
  initialName = '',
  backLabel,
  onBack,
  onExpired,
  onFinish,
  onCreated
}: CreateCommunityViewProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [description, setDescription] = useState('');
  const [city, setCity] = useState('');
  const [nameError, setNameError] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const finishRef = useRef<HTMLButtonElement>(null);

  // The submit button leaves the page with the form; focus would otherwise fall to the body.
  useEffect(() => {
    if (created) finishRef.current?.focus();
  }, [created]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const normalized = stripEdgeWhitespace(name);
    if (!normalized || Array.from(normalized).length > 80) {
      setNameError(true);
      nameRef.current?.focus();
      return;
    }
    setNameError(false);
    setCreateError(null);
    setCreating(true);
    try {
      const { id } = await createCommunity({
        data: {
          name: normalized,
          visibility,
          join_policy: visibility === 'public' ? 'instant' : 'admin_approval',
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(city.trim() ? { city_label: city.trim() } : {})
        }
      });
      if (onCreated) onCreated(id);
      else setCreated(true);
    } catch (error) {
      if (isSessionExpired(error)) return onExpired();
      const message = error instanceof Error ? error.message : '';
      setCreateError(
        Object.hasOwn(createLimitErrors, message)
          ? (createLimitErrors[message] ?? 'createFailed')
          : 'createFailed'
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <>
      <TopBar
        xstyle={ui.bar}
        titleAs="p"
        title={t('communityOnboarding.createTitle')}
        backAction={
          created
            ? undefined
            : { label: backLabel ?? t('communityOnboarding.back'), onClick: onBack }
        }
      />
      <form onSubmit={(event) => void submit(event)} noValidate {...stylex.props(ui.form)}>
        <h1 {...stylex.props(ui.title)}>{t('communityOnboarding.createLead')}</h1>
        {created ? (
          <>
            <output id="community-created" {...stylex.props(ui.status)}>
              {t('communityOnboarding.created')}
            </output>
            <Button ref={finishRef} aria-describedby="community-created" onClick={onFinish}>
              {t('communityOnboarding.finish')}
            </Button>
          </>
        ) : (
          <>
            <TextField
              id="community-name"
              name="name"
              ref={nameRef}
              label={t('communityOnboarding.nameLabel')}
              placeholder={t('communityOnboarding.nameExample')}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              required
              error={nameError ? t('communityOnboarding.invalidName') : undefined}
            />
            <TextField
              id="community-city"
              name="city"
              label={t('communityOnboarding.cityLabel')}
              placeholder={t('communityOnboarding.cityExample')}
              value={city}
              onChange={(event) => setCity(event.target.value)}
              maxLength={120}
            />
            <TextField
              id="community-description"
              name="description"
              label={t('communityOnboarding.descriptionLabel')}
              placeholder={t('communityOnboarding.descriptionExample')}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
            />
            <div {...stylex.props(ui.visibilityCard)}>
              <span id="community-visibility-label" {...stylex.props(ui.label)}>
                {t('communityOnboarding.visibilityLegend')}
              </span>
              <RadioGroup
                aria-labelledby="community-visibility-label"
                name="visibility"
                value={visibility}
                onValueChange={(value) => setVisibility(value)}
                {...stylex.props(ui.radioGroup)}
              >
                {(['public', 'private'] as const).map((option) => (
                  <OptionCard
                    key={option}
                    value={option}
                    title={t(`communityOnboarding.${option}`)}
                    meta={t(`communityOnboarding.${option}Help`)}
                  />
                ))}
              </RadioGroup>
            </div>
            <StickyActions
              as="footer"
              helper={t('communityOnboarding.adminNote')}
              xstyle={ui.actions}
              data-community-actions
            >
              {createError && (
                <p role="alert" {...stylex.props(ui.error)}>
                  {t(`communityOnboarding.${createError}`)}
                </p>
              )}
              <Button type="submit" busy={creating}>
                {t(creating ? 'communityOnboarding.creating' : 'communityOnboarding.createSubmit')}
              </Button>
            </StickyActions>
          </>
        )}
      </form>
    </>
  );
}
