import { Icon } from '@crefle/web-ui';

export interface FieldLabelProps {
  htmlFor: string;
  label: string;
  required?: boolean;
  hint?: string;
  hintId?: string;
}

export const FieldLabel = ({ htmlFor, label, required = false, hint, hintId }: FieldLabelProps) => (
  <span className="field-label">
    <label htmlFor={htmlFor}>{label}</label>
    {required && (
      <span className="required-mark" aria-hidden="true">
        {' '}
        *
      </span>
    )}
    {hint !== undefined && (
      <span
        id={hintId}
        className="iqc-inspection-action-note inspection-standard-label-hint"
        data-tone="info"
      >
        <Icon name="info" size={14} aria-hidden />
        {hint}
      </span>
    )}
  </span>
);
