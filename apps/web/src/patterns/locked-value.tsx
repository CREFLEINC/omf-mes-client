import { LockedFieldIcon } from './master/code-lock-label';

export const LockedValue = ({ id, label, value }: { id: string; label: string; value: string }) => (
  <div className="field-cell">
    <span className="field-label">
      <span id={id}>{label}</span>
    </span>
    <p className="readonly-value locked-value" aria-labelledby={id}>
      <span className="locked-value-text">{value}</span>
      <LockedFieldIcon />
    </p>
  </div>
);
