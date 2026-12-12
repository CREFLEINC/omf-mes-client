import { Button } from '@crefle/web-ui';
import { useId } from 'react';

export interface DisabledActionProps {
  label: string;
  reason: string;
  className?: string;
}

export const DisabledAction = ({ label, reason, className }: DisabledActionProps) => {
  const noteId = useId();

  return (
    <div
      className={className === undefined ? 'field-cell' : `field-cell ${className}`}
      title={reason}
    >
      <Button variant="outlined" disabled aria-describedby={noteId}>
        {label}
      </Button>
      <span id={noteId} className="visually-hidden">
        {reason}
      </span>
    </div>
  );
};
