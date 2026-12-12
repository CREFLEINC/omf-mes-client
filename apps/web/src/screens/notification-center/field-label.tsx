export interface FieldLabelProps {
  htmlFor: string;
  label: string;
}

export const FieldLabel = ({ htmlFor, label }: FieldLabelProps) => (
  <span className="field-label">
    <label htmlFor={htmlFor}>{label}</label>
  </span>
);
