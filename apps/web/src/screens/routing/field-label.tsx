export interface FieldLabelProps {
  htmlFor: string;
  label: string;
  required?: boolean;
}

export const FieldLabel = ({ htmlFor, label, required = false }: FieldLabelProps) => (
  <span className="field-label">
    <label htmlFor={htmlFor}>{label}</label>
    {required && (
      <span className="required-mark" aria-hidden="true">
        {' '}
        *
      </span>
    )}
  </span>
);
