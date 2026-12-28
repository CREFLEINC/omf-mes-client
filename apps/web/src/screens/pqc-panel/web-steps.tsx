import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, type ReactNode } from 'react';

import { InspectionQtyLine, type InspectionQtyStatus } from '../../patterns/inspection-qty-line';
import { VerdictButtons } from '../parts-iqc-inspection/verdict-buttons';
import {
  xrfExceededPartCount,
  xrfJudgmentOf,
  xrfSummaryOf,
  type XrfInput,
} from '../parts-iqc-inspection/xrf';
import { XrfSection } from '../parts-iqc-inspection/xrf-section';
import { isKnownCode, type CodeOption } from '../pqc-inspection/code-options';
import {
  isAllJudged,
  judgedCount,
  type MeasurementDrafts,
} from '../pqc-inspection/measurement-draft';
import type { MeasurementRow } from '../pqc-inspection/measurement-rows';
import {
  formatMicro,
  hasQuantityError,
  toMicro,
  toTotals,
  validateQuantities,
  type QuantityDraft,
} from '../pqc-inspection/quantity-draft';

import { WebItemTable } from './web-item-table';

const t = messages.pqcInspectionRegister.web;
const tResult = messages.pqcInspection.result;
const tVerdict = messages.partsIqcInspection.verdict;
const tXrf = messages.partsIqcInspection.xrf;

const ACCEPTED = 'ACCEPTED';
const REJECTED = 'REJECTED';

/** 불합격 수량이 합격 허용 불량 수를 넘을 때만 불합격 — 기준이 없으면 1개부터 불합격(omf-all-around#524). */
export const autoJudgmentOf = (
  draft: QuantityDraft,
  inspectedQty: number,
  acceptanceNumber: number | null,
): string | null => {
  if (hasQuantityError(validateQuantities(draft))) return null;
  const allowed = toMicro(String(acceptanceNumber ?? 0)) ?? 0n;
  if ((toMicro(draft.rejected) ?? 0n) > allowed) return REJECTED;
  const totals = toTotals(draft, inspectedQty);
  return totals.kind === 'counted' && totals.matches && (toMicro(draft.held) ?? 0n) === 0n
    ? ACCEPTED
    : null;
};

/** 자동 판정이 불합격·보류인데 «합격»으로 확정하려면 사유가 필요하다 — 서버와 같은 기준. */
export const needsAcceptReason = (
  draft: QuantityDraft,
  hasRejectedItem: boolean,
  acceptanceNumber: number | null,
): boolean =>
  hasRejectedItem ||
  (toMicro(draft.held) ?? 0n) > 0n ||
  (toMicro(draft.rejected) ?? 0n) > (toMicro(String(acceptanceNumber ?? 0)) ?? 0n);

export const remainingAcceptedOf = (draft: QuantityDraft, inspectedQty: number): string | null => {
  const rejected = draft.rejected.trim() === '' ? 0n : toMicro(draft.rejected);
  const held = draft.held.trim() === '' ? 0n : toMicro(draft.held);
  const total = toMicro(String(inspectedQty));
  if (rejected === null || held === null || total === null) return null;
  const remaining = total - rejected - held;
  return formatMicro(remaining < 0n ? 0n : remaining);
};

const FIELD_OF: Record<string, keyof QuantityDraft> = {
  acceptedQty: 'accepted',
  rejectedQty: 'rejected',
  heldQty: 'held',
};

export interface PqcWebStepsProps {
  rows: MeasurementRow[];
  drafts: MeasurementDrafts;
  onPasteDrafts?: (next: MeasurementDrafts) => void;
  onValueChange: (key: string, value: string) => void;
  onItemJudgmentChange: (key: string, judgment: string) => void;
  itemJudgmentOptions: CodeOption[];
  uomCodeOf: (uomId: number | null) => string | null;
  itemsLoading: boolean;
  inspectionPlanVersionId: number | null;
  inspectedQty: number;
  /** 검사 기준의 합격 허용 불량 수 — 없으면 불합격 1개부터 불합격으로 본다. */
  acceptanceNumber?: number | null;
  inspectionRound: number | null;
  uomCode: string | null;
  draft: QuantityDraft;
  onChange: (draft: QuantityDraft) => void;
  fieldErrors: Record<string, string>;
  errorBanner?: ReactNode;
  showErrors: boolean;
  judgmentOptions: CodeOption[];
  judgment: string;
  onJudgmentChange: (code: string) => void;
  isLocked: boolean;
  judgmentBelow?: ReactNode;
  infoTop?: ReactNode;
  xrf?: XrfInput;
}

export const PqcWebSteps = ({
  rows,
  drafts,
  onValueChange,
  onPasteDrafts,
  onItemJudgmentChange,
  itemJudgmentOptions,
  uomCodeOf,
  itemsLoading,
  inspectionPlanVersionId,
  inspectedQty,
  acceptanceNumber = null,
  inspectionRound,
  uomCode,
  draft,
  onChange,
  fieldErrors,
  errorBanner,
  showErrors,
  judgmentOptions,
  judgment,
  onJudgmentChange,
  isLocked,
  judgmentBelow,
  infoTop,
  xrf,
}: PqcWebStepsProps) => {
  const xrfParts = xrf?.parts ?? [];
  const xrfForm = xrf?.form ?? {};
  const xrfVerdict = xrfJudgmentOf(xrfSummaryOf(xrfParts, xrfForm));
  const withUnit = (value: string): string => (uomCode === null ? value : `${value} ${uomCode}`);
  const errors = validateQuantities(draft);
  const totals = toTotals(draft, inspectedQty);
  const serverErrorOf = (key: keyof QuantityDraft): string | undefined => {
    const entry = Object.entries(FIELD_OF).find(([, local]) => local === key);
    return entry === undefined ? undefined : fieldErrors[entry[0]];
  };

  const autoFilled = useRef<string | null>(null);
  const setJudgment = (code: string): void => {
    onJudgmentChange(code);
  };
  const expectedOf = (next: QuantityDraft): string | null => {
    const judgments = rows.map((row) => drafts[row.key]?.judgment ?? '');
    if (judgments.includes(REJECTED) || xrfVerdict === REJECTED) return REJECTED;
    const fromQty = autoJudgmentOf(next, inspectedQty, acceptanceNumber);
    if (fromQty !== ACCEPTED) return fromQty;
    if (xrfVerdict === null) return null;
    const required = rows.filter((row) => row.required);
    const targets = required.length > 0 ? required : rows;
    return targets.every((row) => drafts[row.key]?.judgment === ACCEPTED) ? ACCEPTED : null;
  };
  const applyAuto = (next: QuantityDraft): void => {
    if (isLocked || (autoFilled.current === null && judgment !== '')) return;
    const expected = expectedOf(next);
    if (expected !== null && isKnownCode(judgmentOptions, expected)) {
      autoFilled.current = expected;
      if (expected !== judgment) setJudgment(expected);
    } else if (autoFilled.current !== null && judgment === autoFilled.current) {
      autoFilled.current = null;
      setJudgment('');
    }
  };

  const judgmentsKey = `${rows.map((row) => drafts[row.key]?.judgment ?? '').join('|')}#${String(xrfVerdict)}`;
  const lastJudgmentsKey = useRef(judgmentsKey);
  useEffect(() => {
    if (lastJudgmentsKey.current === judgmentsKey) return;
    lastJudgmentsKey.current = judgmentsKey;
    applyAuto(draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [judgmentsKey]);

  // 입력 뒤에 검사 기준이 도착하면 자동으로 채운 판정만 다시 맞춘다.
  useEffect(() => {
    if (autoFilled.current !== null) applyAuto(draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acceptanceNumber]);

  const status: InspectionQtyStatus =
    totals.kind !== 'counted'
      ? { kind: 'uncountable' }
      : {
          kind: totals.remaining < 0n ? 'over' : 'short',
          total: withUnit(formatMicro(totals.inspected)),
          amount: withUnit(
            formatMicro(totals.remaining < 0n ? -totals.remaining : totals.remaining),
          ),
          isZero: totals.remaining === 0n,
        };
  const expected = expectedOf(draft);
  // 「(불량 항목 N)」 — NG 시료가 하나라도 있는 검사 항목 수(표시만 · 판정·수량은 그대로 · omf-all-around#504)
  const ngItemCount =
    new Set(
      rows
        .filter((row) => drafts[row.key]?.judgment === REJECTED)
        .map((row) => row.inspectionItemSpecId),
    ).size + xrfExceededPartCount(xrfParts, xrfForm);
  const expectedText =
    expected === null
      ? null
      : (judgmentOptions.find((option) => option.value === expected)?.label ?? expected);

  return (
    <>
      <section className="iqc-result-card" aria-label={t.drawer.infoBox}>
        {infoTop}
        <div className="pqc-web-inspected-row">
          <div className="iqc-inspection-qty-body">
            <InspectionQtyLine
              uomCode={uomCode}
              disabled={isLocked}
              status={status}
              fields={[
                ...(
                  [
                    ['accepted', t.quantity.accepted],
                    ['rejected', t.quantity.rejected],
                    ['held', t.quantity.held],
                  ] as const
                ).map(([key, label]) => ({
                  key,
                  kind: key,
                  label,
                  value: draft[key],
                  onChange: (raw: string) => {
                    const typed = { ...draft, [key]: raw };
                    const remaining =
                      key === 'accepted' ? null : remainingAcceptedOf(typed, inspectedQty);
                    const next = remaining === null ? typed : { ...typed, accepted: remaining };
                    onChange(next);
                    applyAuto(next);
                  },
                  error:
                    serverErrorOf(key) ??
                    (showErrors && errors[key] ? tResult.quantityInvalid : undefined),
                })),
              ]}
            />
          </div>
        </div>
        {inspectionRound !== null && (
          <p className="field-note">{t.quantity.round(inspectionRound)}</p>
        )}
        {errorBanner}
      </section>
      {inspectionPlanVersionId !== null && (rows.length > 0 || xrfParts.length === 0) && (
        <section className="iqc-result-card" aria-label={t.items.heading}>
          <WebItemTable
            inStep
            rows={rows}
            drafts={drafts}
            onValueChange={onValueChange}
            onPasteDrafts={onPasteDrafts}
            onJudgmentChange={onItemJudgmentChange}
            judgmentOptions={itemJudgmentOptions}
            uomCodeOf={uomCodeOf}
            isLoading={itemsLoading}
            isLocked={isLocked}
            footer={null}
          />
        </section>
      )}
      {xrf !== undefined && xrfParts.length > 0 && (
        <section className="iqc-result-card" aria-label={tXrf.heading}>
          <XrfSection
            parts={xrfParts}
            form={xrfForm}
            disabled={isLocked}
            onChange={xrf.onChange}
            reports={xrf.reports}
          />
        </section>
      )}
      <section className="iqc-result-card" aria-label={t.judgmentBox}>
        <div className="iqc-result-verdict" data-judgment={judgment || undefined}>
          <h3 className="parts-iqc-sub-title">
            {t.judgmentBox}
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </h3>
          {judgmentOptions.length === 0 ? (
            <span className="parts-iqc-muted">{tResult.judgmentUnavailable}</span>
          ) : (
            <VerdictButtons
              label={t.judgmentBox}
              options={judgmentOptions}
              value={judgment === '' ? null : judgment}
              disabled={isLocked}
              onChange={(code) => {
                // 자동으로 채운 판정은 첫 클릭에 내 선택으로 굳히고, 다시 누르면 해제한다(#493).
                const kept = code === null && autoFilled.current !== null ? judgment : '';
                autoFilled.current = null;
                onJudgmentChange(code ?? kept);
              }}
            />
          )}
          {isLocked || expected === null || expectedText === null ? null : (
            <span className="iqc-result-auto">
              <span className="parts-iqc-auto-label">{t.autoResult}</span>
              <Chip size="sm" status={expected === REJECTED ? 'error' : 'success'}>
                {expectedText}
              </Chip>
              <span className="parts-iqc-muted">{tVerdict.defectItems(ngItemCount)}</span>
            </span>
          )}
        </div>
        {judgmentOptions.length > 0 && !isKnownCode(judgmentOptions, judgment) && (
          <p className="field-note">{tResult.judgmentUnknown(judgment)}</p>
        )}
        {judgmentBelow}
      </section>
    </>
  );
};
