import { AlertBanner, Breadcrumb, Button, PageHeader, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { HOME_PATH, useSession } from '../../patterns/session';
import { ChangeErrorBanner } from './change-error-banner';
import { boundField, splitInvalidErrors } from './change-outcome';
import {
  ALL_ERRORS_REVEALED,
  MIN_NEW_PASSWORD_LENGTH,
  NO_ERRORS_REVEALED,
  emptyPasswordDraft,
  firstInvalidField,
  hideResolved,
  revealOnBlur,
  validatePasswordDraft,
  type PasswordDraft,
  type PasswordFieldErrors,
  type PasswordFieldName,
  type RevealedErrors,
} from './password-draft';
import { PasswordField } from './password-field';
import { useChangePassword } from './queries';

const t = messages.passwordChange;

const FIRST_HISTORY_ENTRY_KEY = 'default';

export const PasswordChangeScreen = () => {
  const [draft, setDraft] = useState<PasswordDraft>(emptyPasswordDraft);
  const [revealed, setRevealed] = useState<RevealedErrors>(NO_ERRORS_REVEALED);

  const currentRef = useRef<HTMLInputElement>(null);
  const newRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { session, signIn } = useSession();

  const isForced = session?.mustChangePassword === true;

  const leave = (): void => {
    if (isForced || location.key === FIRST_HISTORY_ENTRY_KEY) {
      void navigate(HOME_PATH);

      return;
    }

    void navigate(-1);
  };

  const change = useChangePassword({
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.toast.changed });

      if (session !== null && session.mustChangePassword) {
        signIn({ ...session, mustChangePassword: false });
      }

      leave();
    },
  });

  const outcomeKind = change.outcome?.kind;

  useEffect(() => {
    if (outcomeKind !== 'currentMismatch') return;

    currentRef.current?.focus();
    currentRef.current?.select();
  }, [outcomeKind]);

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

  const localErrors = validatePasswordDraft(draft);

  const errorOf = (field: PasswordFieldName): string | undefined =>
    serverFieldErrors[field] ?? (revealed[field] ? localErrors[field] : undefined);

  const changeField = (field: PasswordFieldName, value: string): void => {
    const next = { ...draft, [field]: value };

    setDraft(next);
    setRevealed((prev) => hideResolved(prev, next));

    const bound = change.outcome === null ? null : boundField(change.outcome);

    if (bound === null || bound === field) change.resetIfIdle();
  };

  const blurField = (field: PasswordFieldName): void => {
    setRevealed((prev) => revealOnBlur(prev, draft, field));
  };

  const sendChange = (): void => {
    if (change.isSubmitting) return;

    setRevealed(ALL_ERRORS_REVEALED);

    const invalidField = firstInvalidField(localErrors);

    if (invalidField !== undefined) {
      const refs = {
        currentPassword: currentRef,
        newPassword: newRef,
        confirmPassword: confirmRef,
      };

      refs[invalidField].current?.focus();

      return;
    }

    change.submit(draft);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    sendChange();
  };

  return (
    <>
      <PageHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb items={[{ label: t.title }]} aria-label={messages.common.shell.breadcrumb} />
        }
      />

      <div className="pane password-card">
        {isForced && (
          <div className="banner-slot">
            <AlertBanner variant="info">{t.forcedNotice}</AlertBanner>
          </div>
        )}

        {change.outcome !== null && (
          <ChangeErrorBanner outcome={change.outcome} onRetry={change.retry} />
        )}

        <form noValidate onSubmit={handleSubmit}>
          <div className="password-fields">
            <PasswordField
              label={t.fields.currentPassword}
              value={draft.currentPassword}
              autoComplete="current-password"
              error={errorOf('currentPassword')}
              inputRef={currentRef}
              onChange={(value) => {
                changeField('currentPassword', value);
              }}
              onBlur={() => {
                blurField('currentPassword');
              }}
            />

            <PasswordField
              label={t.fields.newPassword}
              value={draft.newPassword}
              autoComplete="new-password"
              helperText={t.notice(MIN_NEW_PASSWORD_LENGTH)}
              error={errorOf('newPassword')}
              inputRef={newRef}
              onChange={(value) => {
                changeField('newPassword', value);
              }}
              onBlur={() => {
                blurField('newPassword');
              }}
            />

            <PasswordField
              label={t.fields.confirmPassword}
              value={draft.confirmPassword}
              autoComplete="new-password"
              error={errorOf('confirmPassword')}
              inputRef={confirmRef}
              onChange={(value) => {
                changeField('confirmPassword', value);
              }}
              onBlur={() => {
                blurField('confirmPassword');
              }}
            />
          </div>

          <div className="form-actions">
            <Button type="button" variant="outlined" onClick={leave}>
              {messages.common.cancel}
            </Button>

            <Button type="submit" variant="filled" loading={change.isSubmitting}>
              {t.actions.submit}
            </Button>
          </div>
        </form>
      </div>
    </>
  );
};
