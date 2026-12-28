import { messages } from '@omf-mes/i18n';

import { useEffect } from 'react';

import {
  PuEnterKey,
  PuKeypad,
  PuSection,
  PuTextKeyboard,
  applyKeypadKey,
} from '../../patterns/pop-uniform';
import { JUDGMENT_CHANGE_REASON_MAX } from '../oqc-inspection/judgment-change';
import type { ShipmentMeasurements } from '../oqc-inspection/shipment-measurements';
import { DATA_TYPES } from '../pqc-inspection/measurement-draft';
import { CHANGE_REASON_KEY } from './work-parts';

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

export interface PadFocusRequest {
  key: string;
  seq: number;
}

export const padKeysOf = (form: ShipmentMeasurements): string[] =>
  form.rows.filter((row) => row.dataTypeCode !== DATA_TYPES.boolean).map((row) => row.key);

export const hasPadRows = (form: ShipmentMeasurements): boolean => padKeysOf(form).length > 0;

export const nextPadKey = (keys: readonly string[], current: string | null): string | null => {
  if (current === null) return null;
  const index = keys.indexOf(current);
  return index < 0 ? null : (keys[index + 1] ?? null);
};

export const focusPadInput = (key: string): boolean => {
  const input = document.querySelector<HTMLInputElement>(`[data-pad-key="${CSS.escape(key)}"]`);
  if (input === null || input.disabled) return false;
  input.focus();
  return true;
};

export const usePadFocus = (request: PadFocusRequest | null): void => {
  useEffect(() => {
    if (request !== null) focusPadInput(request.key);
  }, [request]);
};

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

export const changeReasonPadTarget = (value: string, set: (next: string) => void): PadTarget => ({
  key: CHANGE_REASON_KEY,
  label: messages.oqcInspection.result.judgmentChange.reason,
  numeric: false,
  value,
  set: (next) => {
    if (next.length <= JUDGMENT_CHANGE_REASON_MAX) set(next);
  },
});

export const isTextPad = (target: PadTarget | null): boolean => target !== null && !target.numeric;

export const PopOqcPad = ({
  target,
  disabled,
  onEnter,
}: {
  target: PadTarget | null;
  disabled: boolean;
  onEnter: () => void;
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
        <div className="pu-keypad">
          <PuEnterKey onEnter={onEnter} disabled={disabled} />
        </div>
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
        onEnter={onEnter}
      />
    )}
  </PuSection>
);
