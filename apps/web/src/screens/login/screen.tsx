import { Button, Card, Field, Icon, IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { ADMIN_PRODUCT_NAME, ADMIN_WEB_NAME } from '../../patterns/admin-brand';
import { AppVersionText } from '../../patterns/app-version-text';
import { LocaleSelect } from '../../patterns/locale-select';
import { localizedLabel } from '../../patterns/localized-label';
import { resolveSignedInPath, useSession } from '../../patterns/session';

import {
  emptyLoginDraft,
  firstEmptyField,
  LOGIN_ID_MAX_LENGTH,
  type LoginDraft,
} from './login-draft';
import { LoginErrorBanner } from './login-error-banner';
import { useLogin } from './queries';

const t = messages.login;

export const LoginScreen = () => {
  const [draft, setDraft] = useState<LoginDraft>(emptyLoginDraft);
  const [isPasswordShown, setIsPasswordShown] = useState(false);
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);

  const loginIdRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const titleId = useId();
  const reasonId = useId();

  const navigate = useNavigate();
  const location = useLocation();

  const { signIn } = useSession();

  const returnState: unknown = location.state;

  const login = useLogin({
    onSuccess: (session) => {
      signIn(session);

      const nextPath = resolveSignedInPath(returnState, session);

      void navigate(nextPath, { replace: true });
    },
  });

  const blockReason = login.isSubmitting ? t.actionReasons.submitting : undefined;

  const syncCapsLock = (event: KeyboardEvent<HTMLInputElement>): void => {
    setIsCapsLockOn(event.getModifierState('CapsLock'));
  };

  const changeDraft = (patch: Partial<LoginDraft>): void => {
    setDraft((prev) => ({ ...prev, ...patch }));
    login.resetIfIdle();
  };

  const sendLogin = (): void => {
    if (login.isSubmitting) return;

    const emptyField = firstEmptyField(draft);

    if (emptyField !== undefined) {
      (emptyField === 'loginId' ? loginIdRef : passwordRef).current?.focus();

      return;
    }

    login.submit(draft);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    sendLogin();
  };

  return (
    <main className="login-shell" aria-labelledby={titleId}>
      <div className="login-locale">
        <LocaleSelect />
      </div>

      <div className="login-stack">
        <Card className="login-card" surface="base" elevation={3}>
          <Card.Header className="login-head">
            <p className="login-brand">
              <strong>{ADMIN_PRODUCT_NAME}</strong>{' '}
              <span className="login-brand-app">{localizedLabel(ADMIN_WEB_NAME)}</span>
            </p>
            <h1 id={titleId} className="login-title">
              {t.title}
            </h1>
          </Card.Header>

          <Card.Body className="login-body">
            {login.outcome !== null && (
              <LoginErrorBanner outcome={login.outcome} onRetry={sendLogin} />
            )}

            <form onSubmit={handleSubmit}>
              <div className="login-fields">
                <Field label={t.fields.loginId} fullWidth>
                  {({ controlId }) => (
                    <TextField
                      ref={loginIdRef}
                      id={controlId}
                      size="lg"
                      aria-required="true"
                      value={draft.loginId}
                      maxLength={LOGIN_ID_MAX_LENGTH}
                      autoComplete="username"
                      autoFocus
                      fullWidth
                      onKeyDown={syncCapsLock}
                      onKeyUp={syncCapsLock}
                      onChange={(event) => {
                        changeDraft({ loginId: event.target.value });
                      }}
                    />
                  )}
                </Field>

                <Field
                  label={t.fields.password}
                  fullWidth
                  helperText={
                    isCapsLockOn ? (
                      <span className="login-caps">
                        <Icon name="keyboard_capslock" size={16} />
                        {t.hints.capsLock}
                      </span>
                    ) : undefined
                  }
                >
                  {({ controlId, describedById }) => (
                    <div className="login-password">
                      <TextField
                        ref={passwordRef}
                        id={controlId}
                        className="login-password-input"
                        size="lg"
                        aria-required="true"
                        aria-describedby={describedById}
                        type={isPasswordShown ? 'text' : 'password'}
                        value={draft.password}
                        autoComplete="current-password"
                        fullWidth
                        onKeyDown={syncCapsLock}
                        onKeyUp={syncCapsLock}
                        onChange={(event) => {
                          changeDraft({ password: event.target.value });
                        }}
                      />
                      <IconButton
                        icon={isPasswordShown ? 'visibility_off' : 'visibility'}
                        aria-label={
                          isPasswordShown ? t.actions.hidePassword : t.actions.showPassword
                        }
                        onClick={() => {
                          setIsPasswordShown((shown) => !shown);
                        }}
                      />
                    </div>
                  )}
                </Field>
              </div>

              <div className="login-actions">
                <Button
                  type="submit"
                  variant="filled"
                  size="lg"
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
            </form>
          </Card.Body>
        </Card>

        <AppVersionText className="login-version" />
      </div>
    </main>
  );
};
