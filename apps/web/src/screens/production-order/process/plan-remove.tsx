import './plan-remove.css';
import { messages } from '@omf-mes/i18n';
import { Icon } from '@crefle/web-ui';
import { useState, type ReactNode } from 'react';

export interface PlanRemoval {
  label: string;
  confirmLabel: string;
  needsConfirm: boolean;
  onRemove: () => void;
}

const RemoveButton = ({ label, confirmLabel, needsConfirm, onRemove }: PlanRemoval) => {
  const [asking, setAsking] = useState(false);
  const cancel = () => setAsking(false);
  return (
    <button
      type="button"
      className={`erp-wo-plan-remove${asking ? ' is-asking' : ''}`}
      aria-label={asking ? confirmLabel : label}
      onClick={(event) => {
        if (needsConfirm && !asking) setAsking(true);
        else if (event.detail <= 1) onRemove();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') cancel();
      }}
      onBlur={cancel}
      onPointerLeave={cancel}
    >
      {asking ? (
        messages.erpWorkOrderFlow.process.plan.removeShort
      ) : (
        <Icon name="close" size={16} aria-hidden />
      )}
    </button>
  );
};

export const RemovablePlan = ({
  removal,
  children,
}: {
  removal?: PlanRemoval | undefined;
  children: ReactNode;
}) =>
  removal === undefined ? (
    children
  ) : (
    <div className="erp-wo-plan-removable">
      {children}
      <RemoveButton {...removal} />
    </div>
  );
