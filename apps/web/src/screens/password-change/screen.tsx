import { Breadcrumb, Button, Field, PageHeader, TextField, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { InfoLabel } from '../../patterns/info-tip';
import { ChangeErrorBanner } from './change-error-banner';
import { boundField, splitInvalidErrors } from './change-outcome';
import {
  MIN_NEW_PASSWORD_LENGTH,
  canSubmit,
  emptyPasswordDraft,
  submitDisabledReason,
  validatePasswordDraft,
  type PasswordDraft,
  type PasswordFieldErrors,
} from './password-draft';
import { useChangePassword } from './queries';

const t = messages.passwordChange;

const FALLBACK_ROUTE = '/';

const FIRST_HISTORY_ENTRY_KEY = 'default';

export const PasswordChangeScreen = () => {
  const [draft, setDraft] = useState<PasswordDraft>(emptyPasswordDraft);

  const reasonId = useId();
  const newPasswordId = useId();

  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const change = useChangePassword({
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.toast.changed });
      setDraft(emptyPasswordDraft);
    },
  });

  const serverFieldErrors = ((): PasswordFieldErrors => {
    if (change.outcome === null) return {};

    if (change.outcome.kind === 'currentMismatch') {
      const field = boundField(change.outcome);

      return field === null ? {} : { [field]: t.validation.currentMismatch };
    }

    return change.outcome.kind === 'invalid'
      ? splitInvalidErrors(change.outcome.errors).fieldErrors
      : {};
  })();

  const errors: PasswordFieldErrors = {
    ...validatePasswordDraft(draft),
    ...serverFieldErrors,
  };

  const blockReason = change.isSubmitting
    ? t.actionReasons.submitting
    : submitDisabledReason(draft);

  const changeDraft = (patch: Partial<PasswordDraft>): void => {
    setDraft((prev) => ({ ...prev, ...patch }));

    const bound = change.outcome === null ? null : boundField(change.outcome);

    if (bound === null || patch[bound] !== undefined) change.resetIfIdle();
  };

  const sendChange = (): void => {
    if (change.isSubmitting || !canSubmit(draft)) return;

    change.submit(draft);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    sendChange();
  };

  const cancel = (): void => {
    if (location.key === FIRST_HISTORY_ENTRY_KEY) {
      void navigate(FALLBACK_ROUTE);

      return;
    }

    void navigate(-1);
  };

  return (
    <>
      <PageHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb items={[{ label: t.title }]} aria-label={messages.common.shell.breadcrumb} />
        }
      />

      {change.outcome !== null && (
        <ChangeErrorBanner outcome={change.outcome} onRetry={change.retry} />
      )}

      <form className="password-form" onSubmit={handleSubmit}>
        <div className="password-fields">
          <Field label={t.fields.currentPassword} required fullWidth>
            {({ controlId }) => (
              <TextField
                id={controlId}
                aria-required="true"
                type="password"
                value={draft.currentPassword}
                autoComplete="current-password"
                error={errors.currentPassword}
                fullWidth
                onChange={(event) => {
                  changeDraft({ currentPassword: event.target.value });
                }}
              />
            )}
          </Field>

          <div className="field-cell">
            <InfoLabel
              htmlFor={newPasswordId}
              label={t.fields.newPassword}
              info={t.notice(MIN_NEW_PASSWORD_LENGTH)}
              required
            />
            <TextField
              id={newPasswordId}
              aria-required="true"
              type="password"
              value={draft.newPassword}
              autoComplete="new-password"
              error={errors.newPassword}
              fullWidth
              onChange={(event) => {
                changeDraft({ newPassword: event.target.value });
              }}
            />
          </div>

          <Field label={t.fields.confirmPassword} required fullWidth>
            {({ controlId }) => (
              <TextField
                id={controlId}
                aria-required="true"
                type="password"
                value={draft.confirmPassword}
                autoComplete="new-password"
                error={errors.confirmPassword}
                fullWidth
                onChange={(event) => {
                  changeDraft({ confirmPassword: event.target.value });
                }}
              />
            )}
          </Field>
        </div>

        <div className="form-actions">
          <div className="field-cell">
            <Button type="button" variant="outlined" onClick={cancel}>
              {messages.common.cancel}
            </Button>
          </div>

          <div className="field-cell">
            <Button
              type="submit"
              variant="filled"
              disabled={blockReason !== undefined}
              aria-describedby={blockReason === undefined ? undefined : reasonId}
            >
              {t.actions.submit}
            </Button>

            {blockReason !== undefined && (
              <span id={reasonId} className="field-note">
                {blockReason}
              </span>
            )}
          </div>
        </div>
      </form>
    </>
  );
};
