import { Icon } from '@crefle/web-ui';

export interface FieldLabelProps {
  htmlFor: string;
  label: string;
  note?: string;
  required?: boolean;
  optionalMark?: string;
}

export const FieldLabel = ({
  htmlFor,
  label,
  note,
  required = false,
  optionalMark,
}: FieldLabelProps) => (
  <span className="field-label">
    <label htmlFor={htmlFor}>{label}</label>
    {required && (
      <span className="required-mark" aria-hidden="true">
        {' '}
        *
      </span>
    )}
    <LabelAddons note={note} optionalMark={optionalMark} />
  </span>
);

const LabelAddons = ({ note, optionalMark }: { note?: string; optionalMark?: string }) => (
  <>
    {optionalMark !== undefined && <span className="optional-mark"> {optionalMark}</span>}
    {note !== undefined && (
      <span className="iqc-inspection-action-note terminal-map-label-note" data-tone="info">
        <Icon name="info" size={14} aria-hidden />
        {note}
      </span>
    )}
  </>
);
