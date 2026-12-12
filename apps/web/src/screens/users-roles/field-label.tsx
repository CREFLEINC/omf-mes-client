import { InfoTip } from '../../patterns/info-tip';

export interface FieldLabelProps {
  htmlFor: string;
  label: string;
  required?: boolean;
  optionalMark?: string;
  info?: string;
}

export const FieldLabel = ({
  htmlFor,
  label,
  required = false,
  optionalMark,
  info,
}: FieldLabelProps) => {
  const labelNode = (
    <span className="field-label">
      <label htmlFor={htmlFor}>{label}</label>
      {required && (
        <span className="required-mark" aria-hidden="true">
          {' '}
          *
        </span>
      )}
      {optionalMark !== undefined && <span className="optional-mark"> {optionalMark}</span>}
    </span>
  );

  if (info === undefined) return labelNode;

  return (
    <span className="info-label">
      {labelNode}
      <InfoTip text={info} />
    </span>
  );
};
