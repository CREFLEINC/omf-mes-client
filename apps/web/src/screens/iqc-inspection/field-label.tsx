export interface FieldLabelProps {
  htmlFor: string;
  label: string;
  required?: boolean;
  hint?: string;
  unit?: string | null;
}

export const unitSuffix = (unit: string): string => ` · ${unit}`; // ui-check-ignore: C-13 사용자 시안의 라벨 덧붙임 「· EA」(2026-10-29 · #197)

export const FieldLabel = ({
  htmlFor,
  label,
  required = false,
  hint,
  unit = null,
}: FieldLabelProps) => (
  <span className="field-label">
    <label htmlFor={htmlFor}>{label}</label>
    {unit !== null && (
      <span className="iqc-inspection-label-unit" aria-hidden="true">
        {unitSuffix(unit)}
      </span>
    )}
    {required && (
      <span className="required-mark" aria-hidden="true">
        {' *'}
      </span>
    )}
    {hint !== undefined && <span className="iqc-inspection-label-hint">{hint}</span>}
  </span>
);
