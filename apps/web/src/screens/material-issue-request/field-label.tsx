import { InfoTip } from '../../patterns/info-tip';

export interface FieldLabelProps {
  htmlFor: string;
  label: string;
  required?: boolean;
  info?: string;
}

export const FieldLabel = ({ htmlFor, label, required = false, info }: FieldLabelProps) => {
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

  return info === undefined ? (
    text
  ) : (
    <span className="info-label">
      {text}
      <InfoTip text={info} />
    </span>
  );
};
