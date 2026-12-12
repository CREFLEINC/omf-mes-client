import type { ReactNode } from 'react';

export interface FieldLabelProps {
  htmlFor: string;
  label: string;
  required?: boolean;
  hint?: ReactNode;
}

export const FieldLabel = ({ htmlFor, label, required = false, hint }: FieldLabelProps) => (
  <span className="field-label">
    <label htmlFor={htmlFor}>{label}</label>
    {required && (
      <span className="required-mark" aria-hidden="true">
        {' *'}
      </span>
    )}
    {hint}
  </span>
);
