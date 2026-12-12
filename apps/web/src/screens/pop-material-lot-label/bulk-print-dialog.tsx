import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import {
  PuButton,
  PuDialog,
  PuField,
  PuInput,
  PuKeypad,
  PuNote,
  PuUnit,
  applyKeypadKey,
} from '../../patterns/pop-uniform';
import type { IssueUnit } from './issue-unit';

const t = messages.popMaterialLotLabel.precreate.bulk;

export interface BulkPrintDialogProps {
  max: number;
  existing: number;
  byLine?: boolean;
  unit: IssueUnit;
  onCancel: () => void;
  onConfirm: (count: number) => Promise<void>;
}

export const parseBulkCount = (value: string): number | null => {
  const trimmed = value.trim();

  if (!/^\d+$/u.test(trimmed)) return null;
  const count = Number(trimmed);

  return count >= 1 ? count : null;
};

export const BulkPrintDialog = ({
  max,
  existing,
  byLine = false,
  unit,
  onCancel,
  onConfirm,
}: BulkPrintDialogProps) => {
  const fieldId = useId();
  const [value, setValue] = useState(String(Math.min(max, unit ?? max)));
  const [isCollecting, setCollecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = parseBulkCount(value);
  const isOver = count !== null && count > max;
  const canSubmit = count !== null && !isOver && !isCollecting;

  const submit = async (): Promise<void> => {
    if (!canSubmit) return;

    setCollecting(true);
    setError(null);
    try {
      await onConfirm(count);
    } catch {
      setError(t.failed);
      setCollecting(false);
    }
  };

  return (
    <PuDialog
      title={t.title}
      wide
      onClose={onCancel}
      footer={
        <>
          <span className="mll-dim mll-revise-foot">{isOver ? null : t.next}</span>
          <PuButton onClick={onCancel}>{t.cancel}</PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={!canSubmit}
            onClick={() => {
              void submit();
            }}
          >
            {canSubmit ? t.submit(count) : t.submitIdle}
          </PuButton>
        </>
      }
    >
      <div className="mll-batch-wrap">
        <div className="mll-batch">
          <p className="pu-help">{t.lead}</p>
          <PuField label={t.count} required htmlFor={fieldId}>
            <div className="pu-row">
              <PuInput
                id={fieldId}
                target
                inputMode="numeric"
                numeric
                aria-invalid={isOver ? true : undefined}
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                  setError(null);
                }}
              />
              <PuUnit>{t.unit}</PuUnit>
            </div>
            <span className="pu-help">{t.hint(max, existing, Math.max(0, max - existing))}</span>
          </PuField>
          {isOver ? (
            <PuNote tone="bad">
              <b>{t.over(max)}</b> {byLine ? t.overBodyLine(count) : t.overBody(count)}
            </PuNote>
          ) : count === null ? null : (
            <dl className="pu-kv mll-revise-kv">
              <dt>{t.range}</dt>
              <dd>{t.rangeValue(count)}</dd>
              {count > existing ? (
                <>
                  <dt>{t.create}</dt>
                  <dd>{t.createValue(count - existing)}</dd>
                </>
              ) : null}
              <dt>{t.unitLabel}</dt>
              <dd>{unit === null ? t.unitAll : t.unitEach(unit)}</dd>
            </dl>
          )}
          {isCollecting ? <PuNote live>{t.collecting}</PuNote> : null}
          {error === null ? null : <PuNote tone="bad">{error}</PuNote>}
        </div>
        <div className="mll-batch-keypad">
          <PuKeypad
            targetLabel={t.count}
            decimal={false}
            disabled={isCollecting}
            onKey={(key) => {
              setValue((previous) => applyKeypadKey(previous, key, { decimal: false }));
            }}
            onClearAll={() => {
              setValue('');
            }}
          />
        </div>
      </div>
    </PuDialog>
  );
};
