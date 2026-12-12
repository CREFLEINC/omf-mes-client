import { Progress, Radio, RadioGroup, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactElement, type ReactNode } from 'react';

import { Select } from '../../patterns/select';
import { isKnownCode, type CodeOption } from '../pqc-inspection/code-options';
import { canChooseDisposition, type DispositionState } from '../pqc-inspection/disposition';
import {
  formatMicro,
  toMicro,
  toTotals,
  validateQuantities,
  type QuantityDraft,
} from '../pqc-inspection/quantity-draft';

const t = messages.pqcInspectionRegister.web;
const tResult = messages.pqcInspection.result;
const tDisposition = messages.pqcInspection.disposition;
const unknownValue = messages.pqcInspection.emptyValue;

type PadTarget = { key: keyof QuantityDraft | 'inspected'; label: string };

export interface ResultFormProps {
  inspectedDraft: string;
  onInspectedChange: (raw: string) => void;
  inspectedQty: number;
  targetQty: number;
  inspectionRound?: number | null;
  uomCode: string | null;
  draft: QuantityDraft;
  onChange: (draft: QuantityDraft) => void;
  fieldErrors: Record<string, string>;
  errorBanner?: ReactNode;
  showErrors: boolean;
  judgmentOptions: CodeOption[];
  judgment: string;
  onJudgmentChange: (code: string) => void;
  disposition: DispositionState;
  onDispositionChange: (choice: DispositionState) => void;
  onPadFieldChange: (target: PadTarget | null) => void;
  isLocked: boolean;
  judgmentBelow?: ReactNode;
}

const FIELD_OF: Record<string, keyof QuantityDraft> = {
  acceptedQty: 'accepted',
  rejectedQty: 'rejected',
  heldQty: 'held',
};

const rejectedMicro = (raw: string): bigint | null => (raw.trim() === '' ? 0n : toMicro(raw));

const REJECTED_JUDGMENT = 'REJECTED';

const toDisposition = (value: string): DispositionState =>
  value === 'REWORK' || value === 'SCRAP' ? value : null;

export interface PqcJudgmentFieldsProps {
  judgmentOptions: CodeOption[];
  judgment: string;
  onJudgmentChange: (code: string) => void;
  disposition: DispositionState;
  onDispositionChange: (choice: DispositionState) => void;
  rejected: string;
  isLocked: boolean;
  part?: 'all' | 'judgment' | 'disposition';
}

export const PqcJudgmentFields = ({
  judgmentOptions,
  judgment,
  onJudgmentChange,
  disposition,
  onDispositionChange,
  rejected,
  isLocked,
  part = 'all',
}: PqcJudgmentFieldsProps) => {
  const judgmentId = useId();
  const dispositionName = useId();
  const dispositionLabelId = useId();
  const canChoose = canChooseDisposition(rejectedMicro(rejected));

  const judgmentField = (
    <div className="field-cell pqc-web-judgment-field" data-judgment={judgment || undefined}>
      <span className="field-label">
        <label htmlFor={judgmentId}>{t.judgment.label}</label>
        <span className="required-mark" aria-hidden="true">
          {' *'}
        </span>
      </span>
      <Select
        id={judgmentId}
        aria-required
        options={judgmentOptions}
        value={judgment}
        placeholder={
          judgmentOptions.length === 0 ? tResult.judgmentUnavailable : t.judgment.placeholder
        }
        disabled={isLocked || judgmentOptions.length === 0}
        onChange={(code) => {
          onJudgmentChange(code);
          if (code !== REJECTED_JUDGMENT) onDispositionChange(null);
        }}
      />
      {judgmentOptions.length > 0 && !isKnownCode(judgmentOptions, judgment) && (
        <p className="field-note">{tResult.judgmentUnknown(judgment)}</p>
      )}
    </div>
  );

  const dispositionField = judgment === REJECTED_JUDGMENT && (
    <div className="field-cell pqc-web-disposition-field">
      <span className="field-label" id={dispositionLabelId}>
        {tDisposition.heading}
      </span>
      <span className="pqc-web-disposition-note">{tDisposition.note}</span>
      <RadioGroup
        className="pqc-web-disposition"
        name={dispositionName}
        value={disposition ?? ''}
        disabled={isLocked || !canChoose}
        aria-labelledby={dispositionLabelId}
        onChange={(value) => onDispositionChange(value === '' ? null : toDisposition(value))}
      >
        <Radio value="REWORK">{tDisposition.rework}</Radio>
        <Radio value="SCRAP">{tDisposition.scrap}</Radio>
      </RadioGroup>
    </div>
  );

  if (part === 'judgment') return judgmentField;
  return (
    <div className="pqc-web-judgment">
      {part === 'all' && judgmentField}
      {dispositionField}
    </div>
  );
};

export const ResultForm = ({
  inspectedDraft,
  onInspectedChange,
  inspectedQty,
  targetQty,
  inspectionRound = null,
  uomCode,
  draft,
  onChange,
  fieldErrors,
  errorBanner,
  showErrors,
  judgmentOptions,
  judgment,
  onJudgmentChange,
  disposition,
  onDispositionChange,
  isLocked,
  judgmentBelow,
}: ResultFormProps) => {
  const errors = validateQuantities(draft);
  const totals = toTotals(draft, inspectedQty);
  const inspectedInvalid = inspectedDraft.trim() !== '' && toMicro(inspectedDraft) === null;

  const serverErrorOf = (key: keyof QuantityDraft): string | undefined => {
    const entry = Object.entries(FIELD_OF).find(([, local]) => local === key);

    return entry === undefined ? undefined : fieldErrors[entry[0]];
  };

  const withUnit = (value: string): string => (uomCode === null ? value : `${value} ${uomCode}`);

  const isOver = totals.kind === 'counted' && totals.remaining < 0n;
  const isDone = totals.kind === 'counted' && totals.matches;
  const sumText = totals.kind === 'counted' ? formatMicro(totals.sum) : unknownValue;
  const inspectedText =
    totals.kind === 'counted' ? withUnit(formatMicro(totals.inspected)) : unknownValue;
  const overText = isOver ? withUnit(formatMicro(-totals.remaining)) : '';
  const progress =
    totals.kind === 'uncountable'
      ? { value: 0, tone: 'idle' as const }
      : isDone
        ? { value: 100, tone: 'success' as const }
        : isOver
          ? { value: 100, tone: 'error' as const }
          : {
              value:
                totals.inspected > 0n ? Number((totals.sum * 10000n) / totals.inspected) / 100 : 0,
              tone: 'warning' as const,
            };

  const field = (
    label: string,
    value: string,
    error: string | undefined,
    onValue: (raw: string) => void,
  ): ReactElement => (
    <div className="pqc-web-qty-field">
      <TextField
        label={label}
        inputMode="decimal"
        value={value}
        disabled={isLocked}
        error={error}
        onChange={(event) => onValue(event.target.value)}
      />
      {uomCode !== null && <span className="pqc-web-qty-unit">{uomCode}</span>}
    </div>
  );

  const quantityField = (key: keyof QuantityDraft, label: string, invalid: boolean): ReactElement =>
    field(
      label,
      draft[key],
      serverErrorOf(key) ?? (showErrors && invalid ? tResult.quantityInvalid : undefined),
      (raw) => onChange({ ...draft, [key]: raw }),
    );

  return (
    <>
      <section className="pqc-web-section" aria-label={t.quantity.heading}>
        <div className="pqc-web-section-head">
          <h3>{t.quantity.heading}</h3>
          {inspectionRound !== null && (
            <p className="field-note">{t.quantity.round(inspectionRound)}</p>
          )}
          <dl className="pqc-web-qty-base">
            <dt className="pqc-web-progress-label">{t.quantity.targetQty}</dt>
            <dd>{withUnit(String(targetQty))}</dd>
          </dl>
        </div>

        {errorBanner}

        <div className="pqc-web-qty" data-over={isOver ? '' : undefined}>
          {field(
            t.quantity.inspectedQty,
            inspectedDraft,
            showErrors && inspectedInvalid ? tResult.quantityInvalid : undefined,
            onInspectedChange,
          )}
          {quantityField('accepted', t.quantity.accepted, errors.accepted)}
          {quantityField('rejected', t.quantity.rejected, errors.rejected)}
          {quantityField('held', t.quantity.held, errors.held)}
        </div>

        <div
          className="pqc-web-progress"
          data-state={isOver ? 'over' : isDone ? 'done' : undefined}
        >
          <div className="pqc-web-progress-row">
            <span className="pqc-web-progress-sum">
              <span className="pqc-web-progress-label">{t.quantity.entered} </span>
              {totals.kind === 'counted' ? `${sumText} / ${inspectedText}` : sumText}
            </span>
            <span className="pqc-web-progress-status">
              {isOver ? (
                t.quantity.overBy(overText)
              ) : (
                <>
                  <span className="pqc-web-progress-label">{t.quantity.remaining} </span>
                  {totals.kind === 'counted'
                    ? withUnit(formatMicro(totals.remaining))
                    : unknownValue}
                </>
              )}
            </span>
          </div>
          <Progress
            value={progress.value}
            tone={progress.tone}
            label={t.quantity.progressLabel}
            valueText={`${sumText} / ${inspectedText}`}
          />
          {isOver && <p className="field-note">{t.quantity.overNote(overText)}</p>}
        </div>
      </section>

      <section className="pqc-web-section" aria-label={t.judgment.heading}>
        <h3>{t.judgment.heading}</h3>

        <PqcJudgmentFields
          judgmentOptions={judgmentOptions}
          judgment={judgment}
          onJudgmentChange={onJudgmentChange}
          disposition={disposition}
          onDispositionChange={onDispositionChange}
          rejected={draft.rejected}
          isLocked={isLocked}
        />
        {judgmentBelow}
      </section>
    </>
  );
};
