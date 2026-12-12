import { Button, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

const t = messages.common.inspectionHub;

export interface InspectionQtyField {
  key: string;
  label: string;
  value: string;
  onChange: (raw: string) => void;
  kind: 'accepted' | 'held' | 'rejected' | 'inspected';
  error?: string;
  required?: boolean;
}

export type InspectionQtyStatus =
  | { kind: 'uncountable' }
  | { kind: 'short' | 'over'; total: string; amount: string; isZero?: boolean };

export interface InspectionQtyLineProps {
  fields: readonly InspectionQtyField[];
  uomCode: string | null;
  disabled: boolean;
  status: InspectionQtyStatus;
  onConfirm?: (() => void) | null;
  confirmDisabled?: boolean;
  trailing?: ReactNode;
  children?: ReactNode;
  describedBy?: string;
}

export const InspectionQtyLine = ({
  fields,
  uomCode,
  disabled,
  status,
  onConfirm = null,
  confirmDisabled = false,
  trailing = null,
  children,
  describedBy,
}: InspectionQtyLineProps) => {
  const idBase = useId();
  const statusId = `${idBase}-status`;
  const tone =
    status.kind === 'uncountable' || status.kind === 'over'
      ? 'error'
      : status.isZero === true
        ? 'neutral'
        : 'info';

  return (
    <>
      {children}
      <div className="iqc-inspection-qty-line">
        <div className="iqc-inspection-qty-group" data-group="manual" data-count={fields.length}>
          <div className="iqc-inspection-qty-group-fields" data-count={fields.length}>
            {fields.map((field) => {
              const id = `${idBase}-${field.key}`;
              return (
                <div key={field.key} className="iqc-inspection-qty-input" data-kind={field.kind}>
                  <span className="field-label">
                    <label htmlFor={id}>{field.label}</label>
                    {field.required === true && (
                      <span className="required-mark" aria-hidden="true">
                        {' *'}
                      </span>
                    )}
                  </span>
                  <TextField
                    id={id}
                    inputMode="decimal"
                    placeholder="0"
                    value={field.value}
                    disabled={disabled}
                    aria-describedby={describedBy}
                    aria-required={field.required === true || undefined}
                    error={field.error}
                    trailingIcon={
                      uomCode === null ? undefined : (
                        <span className="iqc-inspection-qty-computed-unit">{uomCode}</span>
                      )
                    }
                    onChange={(event) =>
                      field.onChange(event.target.value.replace(/^0+(?=\d)/u, ''))
                    }
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' || onConfirm === null) return;
                      event.preventDefault();
                      if (!confirmDisabled) onConfirm();
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
        <p id={statusId} className="iqc-inspection-qty-status" data-tone={tone} role="status">
          {status.kind === 'uncountable' ? (
            <strong>{t.qtyUncountable}</strong>
          ) : (
            <>
              <span className="iqc-inspection-qty-status-total">{t.qtyTotalOf(status.total)}</span>
              <strong>
                {status.kind === 'over' ? t.qtyOverBy(status.amount) : t.qtyShortBy(status.amount)}
              </strong>
            </>
          )}
        </p>
        {trailing !== null && <div className="iqc-inspection-qty-line-action">{trailing}</div>}
        {onConfirm !== null && (
          <div className="iqc-inspection-qty-line-action">
            <Button
              type="button"
              size="md"
              disabled={disabled || confirmDisabled}
              aria-describedby={confirmDisabled ? statusId : undefined}
              onClick={onConfirm}
            >
              {t.stepConfirm}
            </Button>
          </div>
        )}
      </div>
    </>
  );
};
