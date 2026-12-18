import { messages } from '@omf-mes/i18n';

import { PuKeypad, PuSection, PuTextKeyboard, applyKeypadKey } from '../../patterns/pop-uniform';
import type { ShipmentMeasurements } from '../oqc-inspection/shipment-measurements';
import { DATA_TYPES } from '../pqc-inspection/measurement-draft';

const t = messages.popOqcInspection;
const tu = messages.popUniform;
const sampleTag = messages.pqcInspectionRegister.web.items.sampleTag;

const MAX_DECIMALS = 6;

export interface PadTarget {
  key: string;
  label: string;
  numeric: boolean;
  value: string;
  set: (next: string) => void;
}

export const hasPadRows = (form: ShipmentMeasurements): boolean =>
  form.rows.some((row) => row.dataTypeCode !== DATA_TYPES.boolean);

export const measurementPadTarget = (
  form: ShipmentMeasurements,
  rowKey: string | null,
): PadTarget | null => {
  const row = rowKey === null ? undefined : form.rows.find((each) => each.key === rowKey);
  if (row === undefined || row.dataTypeCode === DATA_TYPES.boolean) return null;
  return {
    key: row.key,
    label: row.sampleCount > 1 ? `${row.itemName} ${sampleTag(row.sampleNo)}` : row.itemName,
    numeric: row.dataTypeCode === DATA_TYPES.numeric,
    value: form.drafts[row.key]?.value ?? '',
    set: (next) => {
      form.changeValue(row.key, next);
    },
  };
};

export const isTextPad = (target: PadTarget | null): boolean => target !== null && !target.numeric;

export const PopOqcPad = ({
  target,
  disabled,
}: {
  target: PadTarget | null;
  disabled: boolean;
}) => (
  <PuSection
    title={isTextPad(target) ? tu.textKeyboard.region : t.result.keypadTitle}
    className={isTextPad(target) ? 'oqc-pad oqc-pad-text' : 'oqc-pad'}
  >
    {target !== null && !target.numeric ? (
      <div className="pu-stack" role="group" aria-label={target.label}>
        <div className="pu-keypad-head">
          <span className="pu-keypad-target">
            <b>{target.label}</b>
          </span>
        </div>
        <PuTextKeyboard
          key={target.key}
          value={target.value}
          disabled={disabled}
          onChange={target.set}
        />
      </div>
    ) : (
      <PuKeypad
        targetLabel={target?.label ?? null}
        disabled={disabled}
        onKey={(key) => {
          if (target === null) return;
          target.set(applyKeypadKey(target.value, key, { maxDecimals: MAX_DECIMALS }));
        }}
        onClearAll={() => {
          target?.set('');
        }}
      />
    )}
  </PuSection>
);
