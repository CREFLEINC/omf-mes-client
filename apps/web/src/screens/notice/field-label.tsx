import { InfoTip } from '../../patterns/info-tip';

export interface FieldLabelProps {
  htmlFor: string;
  label: string;
  info?: string;
  required?: boolean;
}

export const FieldLabel = ({ htmlFor, label, info, required = false }: FieldLabelProps) => {
  const text = (
    <span className="field-label">
      <label htmlFor={htmlFor}>{label}</label>
      {required && (
        <span className="required-mark" aria-hidden="true">
          {' *'}
        </span>
      )}
    </span>
  );

  if (info === undefined) return text;

  return (
    <span className="info-label">
      {text}
      <InfoTip text={info} />
    </span>
  );
};
