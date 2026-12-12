import { InfoTip } from '../../patterns/info-tip';

export interface FieldLabelProps {
  htmlFor: string;
  label: string;
  required?: boolean;
  info?: string;
}

export const FieldLabel = ({ htmlFor, label, required = false, info }: FieldLabelProps) => {
  const fieldLabel = (
    <span className="field-label">
      <label htmlFor={htmlFor}>{label}</label>
      {required && (
        <span className="required-mark" aria-hidden="true">
          {' *'}
        </span>
      )}
    </span>
  );

  if (info === undefined) return fieldLabel;

  return (
    <span className="info-label">
      {fieldLabel}
      <InfoTip text={info} />
    </span>
  );
};
