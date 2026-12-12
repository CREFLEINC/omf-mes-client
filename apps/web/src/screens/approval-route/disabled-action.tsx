import { Button, type ButtonSize } from '@crefle/web-ui';
import { useId } from 'react';

export interface DisabledActionProps {
  label: string;
  reason: string;
  className?: string;
  variant?: 'filled' | 'outlined';
  size?: ButtonSize;
}

export const DisabledAction = ({
  label,
  reason,
  className,
  variant = 'outlined',
  size,
}: DisabledActionProps) => {
  const noteId = useId();

  return (
    <div
      className={className === undefined ? 'field-cell' : `field-cell ${className}`}
      title={reason}
    >
      <Button variant={variant} size={size} disabled aria-describedby={noteId}>
        {label}
      </Button>
      <span id={noteId} className="visually-hidden">
        {reason}
      </span>
    </div>
  );
};
