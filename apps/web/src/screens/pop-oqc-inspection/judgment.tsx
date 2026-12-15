import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import {
  PuButton,
  PuChip,
  PuDialog,
  PuField,
  PuInput,
  PuKv,
  PuNote,
  PuTiles,
  PuUnit,
  type PuChipTone,
  type PuTileOption,
} from '../../patterns/pop-uniform';
import { isKnownCode, labelOfCode, type CodeOption } from '../oqc-inspection/code-options';
import { CONFIRMED_STATUS } from '../oqc-inspection/inspection-status';
import {
  canConfirm,
  hasQuantityError,
  toTotals,
  validateQuantities,
  type QuantityDraft,
  type QuantityErrors,
  type QuantityTotals,
} from '../oqc-inspection/quantity-draft';
import { toTransitionPreview, type TransitionPreview } from '../oqc-inspection/transition-preview';
import type { InspectionResultRound } from '../oqc-inspection/types';
import { ITEM_JUDGMENTS } from '../pqc-inspection/auto-judgment';
import {
  EMPTY_MEASUREMENT_DRAFT,
  type MeasurementDrafts,
} from '../pqc-inspection/measurement-draft';
import type { MeasurementRow } from '../pqc-inspection/measurement-rows';
import { withUom } from '../oqc-inspection/uom-lookup';

const t = messages.popOqcInspection;

const FIELD_OF: Record<keyof QuantityDraft, string> = {
  accepted: 'acceptedQty',
  rejected: 'rejectedQty',
  held: 'heldQty',
};

export const QUANTITY_KEYS: readonly (keyof QuantityDraft)[] = ['accepted', 'rejected', 'held'];

const DIRECTION_TEXT = {
  release: t.warning.directionRelease,
  hold: t.warning.directionHold,
  pending: t.warning.directionPending,
  unknown: t.warning.directionUnknown,
} as const;

const PICKED_DIRECTION_TEXT = {
  release: t.warning.pickedDirectionRelease,
  hold: t.warning.pickedDirectionHold,
  pending: t.warning.pickedDirectionPending,
  unknown: t.warning.directionUnknown,
} as const;

export const judgeOf = (code: string): PuTileOption['judge'] =>
  code === 'ACCEPTED' ? 'ok' : code === 'REJECTED' ? 'ng' : code === 'HELD' ? 'hold' : undefined;

/**
 * #508 검사 항목 결과로 정하는 최종 판정 — NG 가 하나라도 있으면 불합격,
 * 필수 항목을 모두 넣었고 넣은 항목이 모두 OK 면 합격, 그 밖은 정하지 않는다.
 */
export const judgmentFromItems = (
  rows: readonly MeasurementRow[],
  drafts: MeasurementDrafts,
): string | null => {
  const judgmentOf = (row: MeasurementRow): string =>
    (drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT).judgment;
  const judged = rows.filter((row) => judgmentOf(row) !== '');
  if (judged.some((row) => judgmentOf(row) === ITEM_JUDGMENTS.rejected)) return 'REJECTED';
  const requiredDone = rows.every((row) => !row.required || judgmentOf(row) !== '');
  const allOk = judged.every((row) => judgmentOf(row) === ITEM_JUDGMENTS.accepted);
  return judged.length > 0 && requiredDone && allOk ? 'ACCEPTED' : null;
};

export const judgmentTone = (code: string): PuChipTone =>
  code === 'ACCEPTED' ? 'ok' : code === 'REJECTED' ? 'bad' : code === 'HELD' ? 'warn' : 'idle';

export interface PopJudgmentInput {
  active: boolean;
  idleReason: string;
  resetKey: number | null;
  round: InspectionResultRound | null;
  inspectedQty: number;
  draft: QuantityDraft;
  judgmentOptions: CodeOption[];
  judgment: string;
  isSaving: boolean;
  isJustSaved: boolean;
  workerNo: string | null;
  serialBlockedReason?: string | null;
}

export interface PopJudgmentState {
  isLocked: boolean;
  isConfirmed: boolean;
  errors: QuantityErrors;
  totals: QuantityTotals;
  preview: TransitionPreview | null;
  showErrors: boolean;
  blockedReason: string | null;
  openedAt: string | null;
  submit: (event: FormEvent<HTMLFormElement>) => void;
  closeDialog: () => void;
}

export const usePopJudgment = (input: PopJudgmentInput): PopJudgmentState => {
  const { active, idleReason, resetKey, round, inspectedQty, draft } = input;
  const { judgmentOptions, judgment, isJustSaved, workerNo, serialBlockedReason = null } = input;

  const isLocked = round !== null;
  const isConfirmed = round?.statusCode === CONFIRMED_STATUS;
  const errors = validateQuantities(draft);
  const totals = toTotals(draft, inspectedQty);
  const preview = toTransitionPreview(draft, judgment, inspectedQty);
  const [showErrors, setShowErrors] = useState(false);
  const [openedAt, setOpenedAt] = useState<string | null>(null);

  useEffect(() => {
    setShowErrors(false);
    setOpenedAt(null);
  }, [resetKey]);

  useEffect(() => {
    if (isJustSaved) setOpenedAt(null);
  }, [isJustSaved]);

  const blockedReason: string | null = !active
    ? idleReason
    : isLocked
      ? isConfirmed
        ? t.bar.blocked.confirmed
        : t.bar.blocked.draftElsewhere
      : workerNo === null
        ? t.bar.blocked.worker
        : !canConfirm(totals)
          ? t.bar.blocked.totals
          : judgmentOptions.length === 0
            ? t.bar.blocked.judgmentOptions
            : judgment === ''
              ? t.bar.blocked.judgment
              : serialBlockedReason;

  return {
    isLocked,
    isConfirmed,
    errors,
    totals,
    preview,
    showErrors,
    blockedReason,
    openedAt,
    submit: (event) => {
      event.preventDefault();
      setShowErrors(true);

      if (hasQuantityError(errors) || blockedReason !== null) return;

      setOpenedAt(new Date().toISOString());
    },
    closeDialog: () => setOpenedAt(null),
  };
};

export const PopQtySummary = ({
  inspected,
  accepted,
  rejected,
  held,
  uom,
}: {
  inspected: string;
  accepted: string;
  rejected: string;
  held: string;
  uom: string | null;
}) => (
  <div className="oqc-qsum">
    <span>
      {t.result.summary.inspectedQty} <b>{withUom(inspected, uom)}</b>
    </span>
    <span>
      {t.result.summary.accepted} <b>{withUom(accepted, uom)}</b>
    </span>
    <span>
      {t.result.summary.rejected} <b>{withUom(rejected, uom)}</b>
    </span>
    <span>
      {t.result.summary.held} <b>{withUom(held, uom)}</b>
    </span>
  </div>
);

export interface PopQuantityStepProps {
  formId: string;
  draft: QuantityDraft;
  onChange: (draft: QuantityDraft) => void;
  disabled: boolean;
  target: keyof QuantityDraft | null;
  onTarget: (key: keyof QuantityDraft) => void;
  fieldErrors: Record<string, string>;
  uom: string | null;
}

export const PopQuantityStep = ({
  formId,
  draft,
  onChange,
  disabled,
  target,
  onTarget,
  fieldErrors,
  uom,
}: PopQuantityStepProps) => (
  <div className="oqc-qgrid">
    {QUANTITY_KEYS.map((key) => {
      const id = `${formId}-${key}`;
      const error = fieldErrors[FIELD_OF[key]];

      return (
        <PuField key={key} label={t.result.fields[key]} htmlFor={id}>
          <div className="pu-row">
            <PuInput
              id={id}
              numeric
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={draft[key]}
              disabled={disabled}
              target={target === key}
              need={error !== undefined}
              onFocus={() => {
                onTarget(key);
              }}
              onChange={(event) => {
                onChange({ ...draft, [key]: event.target.value });
              }}
            />
            {uom !== null && <PuUnit>{uom}</PuUnit>}
          </div>
          {error !== undefined && <span className="oqc-field-err">{error}</span>}
        </PuField>
      );
    })}
  </div>
);

export interface PopJudgmentStepProps {
  formId: string;
  state: PopJudgmentState;
  reinspectRound: number | null;
  inspectedQty: number;
  uom: string | null;
  judgmentOptions: CodeOption[];
  judgment: string;
  onJudgmentChange: (code: string) => void;
  disabled: boolean;
  hasLot: boolean;
  fieldErrors: Record<string, string>;
  serials?: ReactNode;
}

export const PopJudgmentStep = ({
  formId,
  state,
  reinspectRound,
  inspectedQty,
  uom,
  judgmentOptions,
  judgment,
  onJudgmentChange,
  disabled,
  hasLot,
  fieldErrors,
  serials,
}: PopJudgmentStepProps) => {
  const { preview, showErrors, errors } = state;
  const quantityError =
    QUANTITY_KEYS.map((key) => fieldErrors[FIELD_OF[key]]).find((error) => error !== undefined) ??
    (showErrors && hasQuantityError(errors) ? t.result.quantityInvalid : undefined);

  return (
    <form
      id={formId}
      className="oqc-jstep"
      aria-label={t.result.judgmentTitle}
      onSubmit={state.submit}
    >
      {reinspectRound !== null && <PuNote>{t.result.reinspectNote(reinspectRound)}</PuNote>}
      {preview !== null && (
        <PopQtySummary
          inspected={String(inspectedQty)}
          accepted={preview.accepted}
          rejected={preview.rejected}
          held={preview.held}
          uom={uom}
        />
      )}
      {quantityError !== undefined && <PuNote tone="bad">{quantityError}</PuNote>}
      <PuField label={t.result.judgmentStep} required>
        <PuTiles
          label={t.result.judgmentStep}
          cols={3}
          value={judgment === '' ? null : judgment}
          disabled={disabled}
          options={judgmentOptions.map((option) => ({
            value: option.value,
            label: option.label,
            judge: judgeOf(option.value),
          }))}
          onChange={onJudgmentChange}
        />
      </PuField>
      {judgmentOptions.length === 0 && <PuNote tone="warn">{t.result.judgmentUnavailable}</PuNote>}
      {!isKnownCode(judgmentOptions, judgment) && (
        <PuNote tone="warn">{t.result.judgmentUnknown(judgment)}</PuNote>
      )}
      {preview !== null && judgment !== '' && (
        <PuNote tone="warn">
          <span>{(hasLot ? DIRECTION_TEXT : PICKED_DIRECTION_TEXT)[preview.direction]}</span>{' '}
          {t.warning.noAmendment}
        </PuNote>
      )}
      {serials}
    </form>
  );
};

export interface PopConfirmDialogProps {
  inspectionRequestNo: string;
  judgmentOptions: CodeOption[];
  judgment: string;
  inspectedQty: number;
  uom: string | null;
  preview: TransitionPreview | null;
  hasLot: boolean;
  serialSummary?: string;
  saveError: ApiError | null;
  onReload: () => void;
  isSaving: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const PopConfirmDialog = ({
  inspectionRequestNo,
  judgmentOptions,
  judgment,
  inspectedQty,
  uom,
  preview,
  hasLot,
  serialSummary,
  saveError,
  onReload,
  isSaving,
  onClose,
  onConfirm,
}: PopConfirmDialogProps) => {
  const close = (): void => {
    if (!isSaving) onClose();
  };
  const facts = [
    { label: t.confirm.request, value: <span className="pu-mono">{inspectionRequestNo}</span> },
    {
      label: t.confirm.judgment,
      value: (
        <PuChip tone={judgmentTone(judgment)}>{labelOfCode(judgmentOptions, judgment)}</PuChip>
      ),
    },
    { label: t.confirm.inspectedQty, value: withUom(String(inspectedQty), uom) },
    ...(preview === null
      ? []
      : [
          { label: t.confirm.accepted, value: withUom(preview.accepted, uom) },
          { label: t.confirm.rejected, value: withUom(preview.rejected, uom) },
          { label: t.confirm.held, value: withUom(preview.held, uom) },
        ]),
    ...(serialSummary === undefined ? [] : [{ label: t.confirm.serials, value: serialSummary }]),
  ];

  return (
    <PuDialog
      title={t.confirm.title}
      onClose={close}
      footer={
        <>
          <PuButton disabled={isSaving} onClick={close}>
            {t.confirm.cancel}
          </PuButton>
          <PuButton variant="primary" disabled={isSaving} onClick={onConfirm}>
            {isSaving ? t.bar.saving : t.confirm.confirm}
          </PuButton>
        </>
      }
    >
      <SaveErrorBanner error={saveError} onReload={onReload} />
      <PuKv cols2 items={facts} />
      {preview !== null && (
        <div className="oqc-confirm-effects">
          <div className="pu-label">{t.confirm.effects}</div>
          <ul>
            <li>
              <b>{(hasLot ? DIRECTION_TEXT : PICKED_DIRECTION_TEXT)[preview.direction]}</b>
            </li>
            <li>{t.warning.picking}</li>
          </ul>
        </div>
      )}
      <PuNote tone="warn">
        <b>{t.confirm.caution}</b> — {t.warning.noAmendment} {t.warning.dispositionPath}
      </PuNote>
    </PuDialog>
  );
};
