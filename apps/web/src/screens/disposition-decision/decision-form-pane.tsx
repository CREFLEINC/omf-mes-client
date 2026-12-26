import { Button, Icon, Radio, RadioGroup, TextArea } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { SaveErrorBanner } from '../../patterns/master';
import {
  CONCESSION,
  isReturnPlanMissing,
  SORT,
  sortSelectionError,
  toBusinessDate,
  withDispositionType,
  type DecisionFormErrors,
  type DecisionFormValue,
} from './decision-form';
import {
  dispositionTypeLabel,
  RETURN_PLAN_CODES,
  type DispositionOption,
} from './disposition-codes';
import type { DispositionLookup } from './lookups';
import { SortSplitPane, sortQtyValues } from './sort-split-pane';
import { formatQty, type NonconformanceLotRow } from './types';

export const typeLockLines = (options: readonly DispositionOption[]): string[] => {
  const notes = options.flatMap((option) =>
    option.lockReason === undefined ? [] : [{ label: option.label, reason: option.lockReason }],
  );
  return [...new Set(notes.map((note) => note.reason))].map((reason) => {
    const labels = notes.filter((note) => note.reason === reason).map((note) => note.label);
    return labels.length === options.length || labels.every((label) => reason.includes(label))
      ? reason
      : `${labels.join(', ')}: ${reason}`;
  });
};

export interface DecisionFormPaneProps {
  value: DecisionFormValue;
  errors: DecisionFormErrors;
  remainingQty?: number | undefined;
  lockReason: string | undefined;
  isUncertain: boolean;
  onCheckOutcome: () => void;
  dispositionOptions: DispositionOption[];
  returnPlanRequired?: boolean;
  today?: Date | undefined;
  uomId: number | undefined;
  uoms: DispositionLookup;
  lots?: readonly NonconformanceLotRow[] | undefined;
  removedLotCount?: number;
  inboundLotNo?: string | null | undefined;
  inspectionRequestNo?: string | null | undefined;
  writeError: ApiError | null;
  isSaving: boolean;
  canCancel: boolean;
  onChange: (value: DecisionFormValue) => void;
  onSave: () => void;
  onCancel: () => void;
  onReload: () => void;
}

const WHOLE_CODES = ['NORMAL', 'SCRAP', 'REWORK', 'RETURN'] as const;
type WholeCode = (typeof WHOLE_CODES)[number];
const isWholeCode = (code: string): code is WholeCode =>
  (WHOLE_CODES as readonly string[]).includes(code);

export const DecisionFormPane = ({
  value,
  errors,
  remainingQty,
  lockReason,
  isUncertain,
  onCheckOutcome,
  dispositionOptions,
  returnPlanRequired = false,
  today,
  uomId,
  uoms,
  lots = [],
  removedLotCount = 0,
  inboundLotNo,
  inspectionRequestNo,
  writeError,
  isSaving,
  canCancel,
  onChange,
  onSave,
  onCancel,
  onReload,
}: DecisionFormPaneProps) => {
  const t = messages.dispositionDecision;
  const groupLabelId = useId();
  const lockReasonId = useId();
  const qtyNoteId = useId();
  const qtyId = useId();
  const optionHintId = useId();
  const sortBlockId = useId();
  const reasonBlockId = useId();
  const planLabelId = useId();
  const planBlockId = useId();
  const validFromId = useId();
  const validToId = useId();
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (writeError !== null) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [writeError]);
  const todayText = toBusinessDate(today ?? new Date());
  const isConcession = value.dispositionTypeCode === CONCESSION;
  const pickType = (code: string): void => {
    const next = withDispositionType(value, code, todayText);
    onChange(
      code === SORT
        ? { ...next, ...sortQtyValues(lots, next.sortLotIds) }
        : { ...next, goodQty: '', defectQty: '' },
    );
  };
  const isLocked = lockReason !== undefined;
  const reasonMissing = value.reason.trim() === '';
  const planMissing = isReturnPlanMissing(value, { returnPlanRequired });
  const isSort = value.dispositionTypeCode === SORT;
  const uomLabel = uomId === undefined ? '' : lookupDisplayLabel(uoms, uomId);
  const remainingText =
    remainingQty === undefined
      ? formatQty(undefined)
      : `${formatQty(remainingQty)}${uomLabel === '' ? '' : ` ${uomLabel}`}`;
  const effect = isConcession
    ? ''
    : isWholeCode(value.dispositionTypeCode)
      ? value.dispositionTypeCode === 'REWORK' &&
        inboundLotNo !== null &&
        inboundLotNo !== undefined
        ? t.form.reworkInboundEffect(inboundLotNo)
        : t.form.effect[value.dispositionTypeCode]
      : undefined;
  const pickedTypeLabel =
    dispositionOptions.find((option) => option.value === value.dispositionTypeCode)?.label ??
    dispositionTypeLabel(value.dispositionTypeCode);
  const sortBlock = isSort ? sortSelectionError(value.sortLotIds, lots.length) : undefined;
  const isAllSelected = isSort && lots.length > 0 && value.sortLotIds.length >= lots.length;
  const saveDescribedBy = isLocked
    ? lockReasonId
    : sortBlock === undefined
      ? undefined
      : sortBlockId;

  const lockNotes = dispositionOptions
    .map((option) => ({
      id: `${optionHintId}-${option.value}`,
      label: option.label,
      reason: option.lockReason,
    }))
    .flatMap((note) => (note.reason === undefined ? [] : [{ ...note, reason: note.reason }]));
  const optionCount = dispositionOptions.length;
  const noSelectableType =
    optionCount > 0 && lockNotes.length === optionCount && value.dispositionTypeCode === '';
  const noTypeReasonId = lockNotes[0]?.id;

  return (
    <div className="disposition-decision-form" role="group" aria-label={t.panes.decision}>
      {writeError !== null && (
        <div ref={errorRef} className="disposition-save-error">
          <SaveErrorBanner error={writeError} onReload={onReload} />
        </div>
      )}

      <div className="disposition-decision-top">
        <div className="field-cell disposition-type-cell">
          <span className="field-label" id={groupLabelId}>
            {t.form.dispositionLabel}
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <RadioGroup
            name="disposition-type"
            orientation="horizontal"
            className="disposition-type-options"
            value={value.dispositionTypeCode}
            disabled={isLocked || dispositionOptions.length === 0}
            aria-labelledby={groupLabelId}
            aria-describedby={isLocked ? lockReasonId : undefined}
            onChange={pickType}
          >
            {dispositionOptions.map((option) => {
              const hintId = `${optionHintId}-${option.value}`;
              return (
                <div
                  key={option.value}
                  className="disposition-type-option"
                  data-selected={value.dispositionTypeCode === option.value ? 'true' : undefined}
                  data-locked={option.lockReason === undefined ? undefined : 'true'}
                  onClick={(event) => {
                    if (
                      event.target instanceof HTMLInputElement &&
                      value.dispositionTypeCode === option.value
                    ) {
                      pickType('');
                    }
                  }}
                >
                  <Radio
                    value={option.value}
                    disabled={option.lockReason !== undefined}
                    aria-describedby={option.lockReason === undefined ? undefined : hintId}
                  >
                    {option.label}
                  </Radio>
                </div>
              );
            })}
          </RadioGroup>
          {lockNotes.map(({ id, reason }) => (
            <span key={id} id={id} className="visually-hidden">
              {reason}
            </span>
          ))}
          {errors.dispositionTypeCode !== undefined && (
            <span className="field-error">{errors.dispositionTypeCode}</span>
          )}
        </div>

        <div className="disposition-qty-card">
          <label className="field-label" htmlFor={qtyId}>
            {t.form.qtyLabel}
          </label>
          <div className="disposition-qty-line">
            <output
              id={qtyId}
              className="disposition-qty-value"
              aria-describedby={[
                isLocked ? lockReasonId : '',
                effect === undefined ? '' : qtyNoteId,
              ]
                .filter((id) => id !== '')
                .join(' ')}
            >
              {remainingText}
            </output>
          </div>
          {errors.decisionQty !== undefined && (
            <span className="field-error disposition-qty-error">{errors.decisionQty}</span>
          )}
        </div>
      </div>

      {returnPlanRequired && (
        <div className="field-cell">
          <span className="field-label" id={planLabelId}>
            {t.returnPlan.label}
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <RadioGroup
            name="disposition-return-plan"
            orientation="horizontal"
            className="disposition-type-options"
            value={value.returnPlanCode}
            disabled={isLocked}
            aria-labelledby={planLabelId}
            onChange={(code) => onChange({ ...value, returnPlanCode: code })}
          >
            {RETURN_PLAN_CODES.map((code) => (
              <div
                key={code}
                className="disposition-type-option"
                data-selected={value.returnPlanCode === code ? 'true' : undefined}
              >
                <Radio value={code}>{t.returnPlan.values[code]}</Radio>
              </div>
            ))}
          </RadioGroup>
          {errors.returnPlanCode !== undefined && (
            <span className="field-error">{errors.returnPlanCode}</span>
          )}
        </div>
      )}

      {isConcession && (
        <div
          className="disposition-concession-fields"
          role="group"
          aria-label={t.concession.requestHeading}
        >
          <div className="field-cell">
            <span className="field-label">
              <label htmlFor={validFromId}>{t.concession.validFrom}</label>
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </span>
            <DatePicker
              id={validFromId}
              value={value.validFrom === '' ? null : value.validFrom}
              max={value.validTo === '' ? undefined : value.validTo}
              disabled={isLocked}
              onChange={(next) => onChange({ ...value, validFrom: next ?? '' })}
            />
            {errors.validFrom !== undefined && (
              <span className="field-error">{errors.validFrom}</span>
            )}
          </div>
          <div className="field-cell">
            <label className="field-label" htmlFor={validToId}>
              {t.concession.validTo}
            </label>
            <DatePicker
              id={validToId}
              clearable
              placeholder={t.concession.validToPlaceholder}
              value={value.validTo === '' ? null : value.validTo}
              min={value.validFrom === '' ? undefined : value.validFrom}
              disabled={isLocked}
              onChange={(next) => onChange({ ...value, validTo: next ?? '' })}
            />
            {errors.validTo !== undefined && <span className="field-error">{errors.validTo}</span>}
          </div>
        </div>
      )}

      {isSort && (
        <SortSplitPane
          lots={lots}
          value={value}
          errors={errors}
          disabled={isLocked}
          describedBy={isLocked ? lockReasonId : undefined}
          allSelectedId={sortBlockId}
          uomLabel={uomLabel}
          inspectionRequestNo={inspectionRequestNo}
          onChange={onChange}
        />
      )}

      <div className="disposition-reason-field">
        <TextArea
          label={t.form.reasonLabel}
          value={value.reason}
          placeholder={t.form.reasonPlaceholder}
          required
          fullWidth
          rows={2}
          disabled={isLocked || noSelectableType}
          aria-describedby={isLocked ? lockReasonId : noSelectableType ? noTypeReasonId : undefined}
          error={errors.reason}
          onChange={(event) => onChange({ ...value, reason: event.target.value })}
        />
      </div>

      {isLocked && (
        <div className="form-actions">
          <p id={lockReasonId} className="field-note form-actions-secondary">
            {lockReason}
          </p>
          {isUncertain && (
            <Button variant="outlined" size="sm" onClick={onCheckOutcome}>
              {t.form.checkOutcome}
            </Button>
          )}
        </div>
      )}
      {!isLocked && sortBlock !== undefined && !isAllSelected && (
        <span id={sortBlockId} className="visually-hidden">
          {sortBlock}
        </span>
      )}

      {reasonMissing && (
        <span id={reasonBlockId} className="visually-hidden">
          {t.form.reasonRequired}
        </span>
      )}
      {planMissing && (
        <span id={planBlockId} className="visually-hidden">
          {t.form.returnPlanRequired}
        </span>
      )}
      <div className="form-actions disposition-decision-actions">
        {effect !== undefined && (
          <span id={qtyNoteId} className="iqc-inspection-action-note" data-tone="info">
            <Icon name="info" size={14} aria-hidden />
            {removedLotCount > 1
              ? t.form.pooledEffect(removedLotCount, remainingText, pickedTypeLabel)
              : t.form.wholeEffect(lots.length, pickedTypeLabel)}
          </span>
        )}
        {isSort && (
          <span className="iqc-inspection-action-note" data-tone="info">
            <Icon name="info" size={14} aria-hidden />
            {t.sort.selectNote}
          </span>
        )}
        <Button variant="outlined" disabled={!canCancel || isSaving} onClick={onCancel}>
          {t.actions.cancel}
        </Button>
        <Button
          disabled={
            isLocked ||
            isSaving ||
            sortBlock !== undefined ||
            noSelectableType ||
            planMissing ||
            reasonMissing
          }
          aria-describedby={
            saveDescribedBy ??
            (noSelectableType
              ? noTypeReasonId
              : planMissing
                ? planBlockId
                : reasonMissing
                  ? reasonBlockId
                  : undefined)
          }
          onClick={onSave}
        >
          {t.actions.save}
        </Button>
      </div>
    </div>
  );
};
