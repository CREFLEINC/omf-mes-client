import { Icon, TextField, type TextFieldProps } from '@crefle/web-ui';
import { type ReactNode, useId } from 'react';

export const CodeLockLabel = ({
  reason,
  reasonId,
  children,
}: {
  reason: string | null;
  reasonId: string;
  children: ReactNode;
}) => {
  if (reason === null) return children;

  return (
    <span className="code-lock-label-row" title={reason}>
      {children}
      <span id={reasonId} className="visually-hidden">
        {reason}
      </span>
    </span>
  );
};

export const LockedFieldIcon = ({ reason }: { reason?: string }) => (
  <span className="locked-field-icon" title={reason} aria-hidden="true">
    <Icon name="lock" size={16} />
  </span>
);

export const CodeLockTextField = ({
  lockReason,
  label,
  required,
  id,
  'aria-describedby': describedBy,
  ...rest
}: Omit<TextFieldProps, 'label' | 'disabled' | 'disabledReason'> & {
  label: string;
  lockReason: string | null;
}) => {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const reasonId = `${inputId}-lock`;

  if (lockReason === null) {
    return (
      <TextField
        {...rest}
        id={inputId}
        label={label}
        required={required}
        aria-describedby={describedBy}
      />
    );
  }

  return (
    <div className="code-lock-field">
      <CodeLockLabel reason={lockReason} reasonId={reasonId}>
        <span className="field-label">
          <label htmlFor={inputId}>{label}</label>
        </span>
      </CodeLockLabel>
      <TextField
        {...rest}
        id={inputId}
        required={required}
        disabled
        aria-describedby={[describedBy, reasonId].filter(Boolean).join(' ')}
        trailingIcon={<LockedFieldIcon reason={lockReason} />}
      />
    </div>
  );
};
