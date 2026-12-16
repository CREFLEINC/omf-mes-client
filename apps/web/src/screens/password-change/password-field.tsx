import { Field, Icon, IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';

const t = messages.passwordChange;

export interface PasswordFieldProps {
  label: string;
  value: string;
  autoComplete: string;
  helperText?: string;
  error?: string;
  inputRef: Ref<HTMLInputElement>;
  onChange: (value: string) => void;
  onBlur: () => void;
}

export const PasswordField = ({
  label,
  value,
  autoComplete,
  helperText,
  error,
  inputRef,
  onChange,
  onBlur,
}: PasswordFieldProps) => {
  const [isShown, setIsShown] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);

  const syncCapsLock = (event: KeyboardEvent<HTMLInputElement>): void => {
    setIsCapsLockOn(event.getModifierState('CapsLock'));
  };

  const helper: ReactNode =
    isFocused && isCapsLockOn ? (
      <span className="password-caps">
        <Icon name="keyboard_capslock" size={16} />
        {t.hints.capsLock}
      </span>
    ) : (
      (helperText ?? <span className="password-help-blank" />)
    );

  return (
    <Field label={label} fullWidth>
      {({ controlId }) => (
        <div className="password-input">
          <TextField
            ref={inputRef}
            id={controlId}
            className="password-input-control"
            aria-required="true"
            type={isShown ? 'text' : 'password'}
            value={value}
            autoComplete={autoComplete}
            helperText={helper}
            error={error}
            fullWidth
            onKeyDown={syncCapsLock}
            onKeyUp={syncCapsLock}
            onFocus={() => {
              setIsFocused(true);
            }}
            onBlur={() => {
              setIsFocused(false);
              onBlur();
            }}
            onChange={(event) => {
              onChange(event.target.value);
            }}
          />
          <IconButton
            icon={isShown ? 'visibility_off' : 'visibility'}
            size="sm"
            tabIndex={-1}
            aria-label={isShown ? t.actions.hide(label) : t.actions.show(label)}
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => {
              setIsShown((shown) => !shown);
            }}
          />
        </div>
      )}
    </Field>
  );
};
