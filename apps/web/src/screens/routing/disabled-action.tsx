import { Button, Chip } from '@crefle/web-ui';
import { useId } from 'react';

export interface DisabledActionProps {
  label: string;
  reason: string;
  className?: string;
  badge?: string;
  quiet?: boolean;
}

export const DisabledAction = ({
  label,
  reason,
  className,
  badge,
  quiet = false,
}: DisabledActionProps) => {
  const noteId = useId();

  if (quiet) {
    return (
      <span className={className} title={reason}>
        <Button variant="outlined" disabled aria-describedby={noteId}>
          {label}
        </Button>
        <span id={noteId} className="visually-hidden">
          {reason}
        </span>
      </span>
    );
  }

  if (badge !== undefined) {
    return (
      <div
        className={
          className === undefined ? 'disabled-action-inline' : `disabled-action-inline ${className}`
        }
      >
        <Button variant="outlined" disabled aria-describedby={noteId}>
          {label}
        </Button>
        <span title={reason}>
          <Chip variant="status" status="idle" aria-hidden="true">
            {badge}
          </Chip>
        </span>
        <span id={noteId} className="visually-hidden">
          {reason}
        </span>
      </div>
    );
  }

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
