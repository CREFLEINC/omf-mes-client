import { Button, type ButtonSize, type ButtonVariant } from '@crefle/web-ui';
import { useId } from 'react';

export interface DisabledActionProps {
  label: string;
  reason: string;
  variant?: Extract<ButtonVariant, 'filled' | 'outlined'>;
  size?: ButtonSize;
}

export const DisabledAction = ({
  label,
  reason,
  variant = 'outlined',
  size,
}: DisabledActionProps) => {
  const noteId = useId();

  return (
    <div className="info-label approval-inbox-disabled-action">
      <Button variant={variant} size={size} disabled aria-describedby={noteId}>
        {label}
      </Button>
      <span id={noteId} className="visually-hidden">
        {reason}
      </span>
    </div>
  );
};
