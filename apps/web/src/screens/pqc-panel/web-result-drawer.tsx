import { Button, Chip, Dialog, Icon, IconButton, TextField } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { DialogWidthGrip } from '../../patterns/dialog-width-grip';
import { FitLine } from '../../patterns/fit-line';
import { InfoTip } from '../../patterns/info-tip';
import { itemSpecCell } from '../../patterns/item-spec';
import { SaveErrorBanner } from '../../patterns/master';
import {
  formatPlantDateTime,
  plantNowLocal,
  PLANT_UTC_OFFSET,
  toPlantDateTimeParts,
} from '../../patterns/plant-time';
import { useSession } from '../../patterns/session';
import { TimeField, type TimeFieldLabels } from '../../patterns/time-field';
import { PlanViewLauncher } from '../iqc-inspection/plan-view-launcher';
import { JudgmentChange } from '../oqc-inspection/judgment-change';
import { historyReducer, startHistory, type FormHistory } from '../parts-iqc-inspection/form-state';
import {
  DirectAttachButton,
  InboundAttachmentTable,
  useLotAttachments,
  useStagedAttachments,
} from '../parts-iqc-inspection/inbound-attachments';
import { splitJudgmentReason, withJudgmentReason } from '../parts-iqc-inspection/judgment-reason';
import type { CodeOption } from '../pqc-inspection/code-options';
import { toConfirmBlockedReason } from '../pqc-inspection/confirm-gate';
import { EMPTY_COVERAGE_DRAFT } from '../pqc-inspection/coverage';
import {
  EMPTY_MEASUREMENT_DRAFT,
  hasValueError,
  isAllJudged,
  toMeasurementDrafts,
  toMeasurementInputs,
  withJudgment,
  withMeasuredValue,
  type MeasurementDrafts,
} from '../pqc-inspection/measurement-draft';
import type { MeasurementRow } from '../pqc-inspection/measurement-rows';
import { RESULT_STATUS, toResultBody, type PlanVersionView } from '../pqc-inspection/queries';
import {
  EMPTY_QUANTITY_DRAFT,
  hasQuantityError,
  toSendableNumber,
  toTotals,
  validateQuantities,
  type QuantityDraft,
} from '../pqc-inspection/quantity-draft';
import type { InspectionRequestDetail } from '../pqc-inspection/types';
import { useItem } from '../production-result/flow-queries';
import { useWorkOrder } from '../production-result/queries';
import type { InspectionResultResponse } from './queries';
import { needsAcceptReason, PqcWebSteps } from './web-steps';
import {
  hasInvalidXrf,
  xrfJudgmentOf,
  xrfMeasurementsOf,
  xrfSummaryOf,
  type XrfForm,
  type XrfPart,
} from '../parts-iqc-inspection/xrf';
import { useXrfReports } from '../parts-iqc-inspection/xrf-report';

type InspectionResultCreate = components['schemas']['InspectionResultCreate'];

const t = messages.pqcInspectionRegister.web;
const leave = messages.common.unsavedLeave;
const tPqc = messages.pqcInspection;
const tIqc = messages.partsIqcInspection;
const td = messages.iqcInboundLot.drawer;
const tDraft = messages.iqcInspection.result;
const empty = tPqc.emptyValue;

const TIME_LABELS: TimeFieldLabels = {
  field: tIqc.lot.inspectedTime,
  hourList: tIqc.lot.inspectedHour,
  minuteList: tIqc.lot.inspectedMinute,
  hourHead: tIqc.lot.hourHead,
  minuteHead: tIqc.lot.minuteHead,
  placeholder: tIqc.lot.timePlaceholder,
};

interface DrawerForm {
  inspectedAt: string;
  draft: QuantityDraft;
  drafts: MeasurementDrafts;
  xrf: XrfForm;
  judgment: string;
  changeReason: string;
  remarks: string;
}

const toOffset = (local: string): string => `${local}:00${PLANT_UTC_OFFSET}`;

const NO_LOTS: [] = [];

const newDraftOf = (targetQty: number): QuantityDraft =>
  targetQty > 0 ? { ...EMPTY_QUANTITY_DRAFT, accepted: String(targetQty) } : EMPTY_QUANTITY_DRAFT;

const blankRowsOf = (rows: readonly MeasurementRow[]): MeasurementRow[] =>
  rows.map((row) => ({ ...row, measured: null }));

export type SaveIntent = 'draft' | 'submit' | 'confirm';

export interface PqcWebResultDrawerProps {
  target: InspectionRequestDetail;
  planVersion: PlanVersionView | null;
  editing: InspectionResultResponse | null;
  /** 재검사면 앞 차수 결과. */
  previousResultId?: number;
  round: number;
  rows: MeasurementRow[];
  xrfParts: readonly XrfPart[];
  savedXrf: XrfForm;
  itemsLoading: boolean;
  itemJudgmentOptions: CodeOption[];
  judgmentOptions: CodeOption[];
  uomCodeOf: (uomId: number | null) => string | null;
  isSending: boolean;
  fieldErrors: Record<string, string>;
  saveError: Parameters<typeof SaveErrorBanner>[0]['error'];
  /** intent — 임시 저장 · 제출 · 저장 뒤 판정 확정(#493). 서버에는 셋 다 작성중 결과로 간다. */
  onSubmit: (body: InspectionResultCreate, intent: SaveIntent) => void;
  /** 판정 확정 권한이 있을 때만 [판정 확정]을 둔다. */
  canConfirm: boolean;
  /** 임시 저장이 끝날 때마다 늘어난다 — 지금 입력을 저장된 상태로 본다. */
  draftSavedSeq: number;
  onDirtyChange: (dirty: boolean) => void;
  onClose: () => void;
}

export const PqcWebResultDrawer = ({
  target,
  planVersion,
  editing,
  previousResultId,
  round,
  rows,
  xrfParts,
  savedXrf,
  itemsLoading,
  itemJudgmentOptions,
  judgmentOptions,
  uomCodeOf,
  isSending,
  fieldErrors,
  saveError,
  onSubmit,
  canConfirm,
  draftSavedSeq,
  onDirtyChange,
  onClose,
}: PqcWebResultDrawerProps) => {
  const { session } = useSession();
  const item = useItem(target.itemId);
  const workOrder = useWorkOrder(target.workOrderId);
  const inspectedAtId = useId();
  const remarksId = useId();

  const [initial] = useState<DrawerForm>(() => {
    if (editing === null) {
      return {
        inspectedAt: plantNowLocal(),
        draft: newDraftOf(target.targetQty),
        drafts: toMeasurementDrafts(rows),
        xrf: savedXrf,
        judgment: '',
        changeReason: '',
        remarks: '',
      };
    }
    const saved = toPlantDateTimeParts(editing.inspectedAt);
    const rejected = String(editing.rejectedQty);
    const stored = splitJudgmentReason(editing.remarks);
    return {
      inspectedAt: saved === null ? plantNowLocal() : `${saved.date}T${saved.time}`,
      draft: { accepted: String(editing.acceptedQty), rejected, held: String(editing.heldQty) },
      drafts: toMeasurementDrafts(rows),
      xrf: savedXrf,
      judgment: editing.overallJudgmentCode ?? '',
      changeReason: stored.reason,
      remarks: stored.remarks,
    };
  });
  const inspectedQty = editing === null ? target.targetQty : editing.inspectedQty;
  const xrfReports = useXrfReports(editing?.inspectionResultId ?? null);

  const [history, setHistory] = useState<FormHistory<DrawerForm>>(() => startHistory(initial));
  const form = history.present;
  const batching = useRef(false);
  const change = (update: (current: DrawerForm) => DrawerForm): void => {
    const coalesce = batching.current;
    if (!coalesce) {
      batching.current = true;
      queueMicrotask(() => {
        batching.current = false;
      });
    }
    setHistory((current) => {
      const next = update(current.present);
      if (!coalesce) return historyReducer(current, { type: 'change', next });
      return next === current.present ? current : { ...current, present: next };
    });
  };
  const undo = (): void => setHistory((current) => historyReducer(current, { type: 'undo' }));
  const redo = (): void => setHistory((current) => historyReducer(current, { type: 'redo' }));

  const staged = useStagedAttachments(target.inspectionRequestId, NO_LOTS);
  const [baseline, setBaseline] = useState(initial);
  const savedSeq = useRef(draftSavedSeq);
  useEffect(() => {
    if (savedSeq.current === draftSavedSeq) return;
    savedSeq.current = draftSavedSeq;
    setBaseline(form);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 임시 저장이 끝난 그 입력을 기준으로 삼는다.
  }, [draftSavedSeq]);
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline) || staged.files.length > 0;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const [asking, setAsking] = useState(false);
  const requestClose = (): void => {
    if (isSending) return;
    if (dirty) setAsking(true);
    else onClose();
  };

  const findRow = (key: string): MeasurementRow | undefined =>
    rows.find((candidate) => candidate.key === key);
  const changeValue = (key: string, value: string): void =>
    change((current) => ({
      ...current,
      drafts: {
        ...current.drafts,
        [key]: withMeasuredValue(
          findRow(key),
          current.drafts[key] ?? EMPTY_MEASUREMENT_DRAFT,
          value,
        ),
      },
    }));
  const changeItemJudgment = (key: string, next: string): void =>
    change((current) => ({
      ...current,
      drafts: {
        ...current.drafts,
        [key]: withJudgment(findRow(key), current.drafts[key] ?? EMPTY_MEASUREMENT_DRAFT, next),
      },
    }));
  const changeDraft = (next: QuantityDraft): void =>
    change((current) => ({ ...current, draft: next }));

  const [inspectedDate = '', inspectedTimeRaw = ''] = form.inspectedAt.split('T');
  const inspectedTime = inspectedTimeRaw.slice(0, 5);
  const changeInspectedAt = (date: string, time: string): void =>
    change((current) => ({
      ...current,
      inspectedAt: date === '' ? '' : `${date}T${time === '' ? '00:00' : time}`,
    }));

  const clearForm = (): void =>
    change((current) => ({
      inspectedAt: current.inspectedAt,
      draft: newDraftOf(inspectedQty),
      drafts: toMeasurementDrafts(blankRowsOf(rows)),
      xrf: {},
      judgment: '',
      changeReason: '',
      remarks: '',
    }));

  const requestFiles = useLotAttachments(target.inspectionRequestId, NO_LOTS);
  const hasFile =
    (!requestFiles.isPending && requestFiles.rows.length > 0) || staged.files.length > 0;
  const allJudged =
    isAllJudged(rows, form.drafts) && xrfSummaryOf(xrfParts, form.xrf).missing === 0;
  const blockedReason = toConfirmBlockedReason({
    isConfirmed: false,
    canInputInspection: true,
    totals: toTotals(form.draft, inspectedQty),
    judgment: form.judgment,
    isAllJudged: allJudged,
    hasFile,
  });
  const draftBlocked =
    isSending ||
    staged.uploading ||
    form.inspectedAt === '' ||
    hasQuantityError(validateQuantities(form.draft)) ||
    hasValueError(rows, form.drafts) ||
    hasInvalidXrf(form.xrf);
  const needsChangeReason =
    form.judgment === 'ACCEPTED' &&
    needsAcceptReason(
      form.draft,
      rows.some((row) => form.drafts[row.key]?.judgment === 'REJECTED') ||
        xrfJudgmentOf(xrfSummaryOf(xrfParts, form.xrf)) === 'REJECTED',
      planVersion?.acceptanceNumber ?? null,
    );
  const reasonMissing = needsChangeReason && form.changeReason.trim() === '';
  const submitBlocked = draftBlocked || blockedReason !== null || reasonMissing;
  const submitTitle =
    blockedReason ??
    (reasonMissing ? messages.oqcInspection.result.judgmentChange.reasonMissing : undefined);
  const [intent, setIntent] = useState<SaveIntent>('submit');

  const submit = async (next: SaveIntent): Promise<void> => {
    if (next === 'draft' ? draftBlocked : submitBlocked) return;
    setIntent(next);
    if (!(await staged.upload(NO_LOTS))) return;
    const inspectedAt = toOffset(form.inspectedAt);
    onSubmit(
      toResultBody({
        inspectionRequestId: target.inspectionRequestId,
        inspectedQty: toSendableNumber(String(inspectedQty)),
        acceptedQty: toSendableNumber(form.draft.accepted),
        rejectedQty: toSendableNumber(form.draft.rejected),
        heldQty: toSendableNumber(form.draft.held),
        uomId: target.uomId,
        overallJudgmentCode: form.judgment,
        inspectedAt,
        // 작성중 결과는 사유 칸을 받지 않아 비고 맨 앞 줄에 싣는다 — IQC 와 같다(#533).
        remarks: needsChangeReason
          ? withJudgmentReason(form.changeReason, form.remarks)
          : form.remarks,
        statusCode: RESULT_STATUS.draft,
        coverage: EMPTY_COVERAGE_DRAFT,
        measurements: [
          ...toMeasurementInputs(rows, form.drafts, inspectedAt),
          ...xrfMeasurementsOf(xrfParts, form.xrf, inspectedAt),
        ],
        previousResultId,
      }),
      next,
    );
  };

  const title = editing === null ? td.addTitle(round) : td.editTitle(round);
  const uomCode = uomCodeOf(target.uomId);
  const planVersionId = target.inspectionPlanVersionId;
  const itemName = item.data?.itemName;
  const itemCode = item.data?.itemCode ?? workOrder.data?.itemCode;
  const condition =
    planVersion === null
      ? null
      : planVersion.samplingRatio !== null
        ? tPqc.detail.sample(planVersion.samplingRatio)
        : planVersion.samplingQty !== null
          ? tPqc.detail.sampleQty(planVersion.samplingQty)
          : null;
  const targetQty =
    uomCode === null ? String(target.targetQty) : `${String(target.targetQty)} ${uomCode}`;

  const targetCells: DetailHeadCell[] = [
    { key: 'itemCode', label: t.summary.itemCode, value: itemCode ?? empty, code: true },
    {
      key: 'itemName',
      label: t.summary.itemName,
      size: 'wide',
      value: <FitLine text={itemName ?? empty} />,
    },
    itemSpecCell({ itemId: target.itemId }),
    {
      key: 'plan',
      label: tIqc.target.plan,
      valueClassName: 'detail-head-action',
      value: (
        <>
          {planVersionId === null
            ? t.summary.noPlan
            : planVersion === null
              ? empty
              : `${planVersion.planCode} · ${messages.iqcInspection.detail.planVersion(planVersion.planVersion)}`}
          {planVersionId !== null && (
            <PlanViewLauncher
              size="sm"
              className="iqc-result-plan-link"
              inspectionPlanVersionId={planVersionId}
              label={messages.iqcInspection.detail.openPlan}
            />
          )}
        </>
      ),
    },
    ...(condition === null
      ? []
      : [{ key: 'condition', label: tIqc.target.condition, value: condition }]),
    { key: 'inspector', label: tIqc.target.inspector, value: session?.worker?.workerName ?? '-' },
  ];
  const infoCells: DetailHeadCell[] = [
    { key: 'workOrder', label: t.summary.workOrder, value: workOrder.data?.workOrderNo ?? empty },
    { key: 'requestNo', label: t.summary.inspectionRequestNo, value: target.inspectionRequestNo },
    { key: 'targetQty', label: t.summary.targetQty, value: targetQty },
    {
      key: 'requestedAt',
      label: t.summary.requestedAt,
      value: formatPlantDateTime(target.requestedAt) ?? target.requestedAt,
    },
    {
      key: 'inspectedAt',
      label: <>{tIqc.lot.inspectedAt}</>,
      size: 'wide',
      valueClassName: 'iqc-result-kv-input',
      value: (
        <>
          <DatePicker
            id={inspectedAtId}
            aria-label={tIqc.lot.inspectedAt}
            value={inspectedDate === '' ? null : inspectedDate}
            onChange={(next) => changeInspectedAt(next, inspectedTime)}
          />
          <TimeField
            labels={TIME_LABELS}
            hour={inspectedTime.slice(0, 2)}
            minute={inspectedTime.slice(3, 5)}
            disabled={false}
            invalid={false}
            onChange={(hour, minute) => changeInspectedAt(inspectedDate, `${hour}:${minute}`)}
          />
        </>
      ),
    },
  ];
  const targetId = useId();
  const infoId = useId();

  return (
    <>
      <Dialog
        open
        size="lg"
        className="iqc-result-dialog pqc-result-dialog"
        closeOnBackdropClick={false}
        showCloseButton={false}
        aria-label={title}
        onClose={requestClose}
      >
        <DialogWidthGrip
          label={tIqc.dialog.widthGrip}
          storageKey="omf-mes:pqc-result-dialog:width"
        />
        <div className="parts-iqc-form iqc-result-form is-single">
          <div className="iqc-result-input iqc-result-single">
            <section className="iqc-result-card" aria-labelledby={targetId}>
              <div className="iqc-result-sec-head">
                <h3 id={targetId} className="parts-iqc-sub-title">
                  {tIqc.target.heading}
                </h3>
                <Chip size="sm" status="info">
                  {messages.iqcInboundLot.results.seq(round)}
                </Chip>
              </div>
              <DetailHead
                label={tIqc.target.heading}
                className="iqc-result-target"
                cells={targetCells}
              />
            </section>

            <PqcWebSteps
              rows={rows}
              drafts={form.drafts}
              onValueChange={changeValue}
              onPasteDrafts={(drafts) => change((current) => ({ ...current, drafts }))}
              onItemJudgmentChange={changeItemJudgment}
              itemJudgmentOptions={itemJudgmentOptions}
              uomCodeOf={uomCodeOf}
              itemsLoading={itemsLoading}
              inspectionPlanVersionId={planVersionId}
              inspectedQty={inspectedQty}
              acceptanceNumber={planVersion?.acceptanceNumber ?? null}
              inspectionRound={null}
              uomCode={uomCode}
              draft={form.draft}
              onChange={changeDraft}
              fieldErrors={fieldErrors}
              showErrors
              judgmentOptions={judgmentOptions}
              judgment={form.judgment}
              onJudgmentChange={(code) => change((current) => ({ ...current, judgment: code }))}
              isLocked={false}
              xrf={{
                parts: xrfParts,
                form: form.xrf,
                onChange: (xrf) => change((current) => ({ ...current, xrf })),
                reports: xrfReports,
              }}
              infoTop={
                <>
                  <h3 id={infoId} className="parts-iqc-sub-title">
                    {t.drawer.infoBox}
                  </h3>
                  <DetailHead
                    label={t.drawer.infoBox}
                    className="iqc-result-target"
                    cells={infoCells}
                  />
                </>
              }
              judgmentBelow={
                <>
                  <JudgmentChange
                    needsReason={needsChangeReason}
                    reason={form.changeReason}
                    onReasonChange={(changeReason) =>
                      change((current) => ({ ...current, changeReason }))
                    }
                    disabled={isSending}
                    className="parts-iqc-stretch"
                  />
                  {planVersionId === null ? (
                    <div className="field-cell pqc-web-remarks-field">
                      <span className="field-label">
                        <label htmlFor={remarksId}>{tPqc.noStandard.remarks}</label>
                        <InfoTip text={t.noStandardNote} />
                      </span>
                      <TextField
                        id={remarksId}
                        fullWidth
                        placeholder={t.remarksPlaceholder}
                        value={form.remarks}
                        onChange={(event) => {
                          const remarks = event.target.value;
                          change((current) => ({ ...current, remarks }));
                        }}
                      />
                    </div>
                  ) : !allJudged ? (
                    <p
                      className="iqc-inspection-action-note attach-confirm-note"
                      data-tone={hasFile ? 'info' : 'warning'}
                      role="status"
                    >
                      <Icon name={hasFile ? 'info' : 'warning'} size={16} aria-hidden />
                      {hasFile ? t.fileUnlocked : t.fileRequired}
                    </p>
                  ) : null}
                </>
              }
            />

            <div className="iqc-result-card">
              <InboundAttachmentTable
                inspectionRequestId={target.inspectionRequestId}
                lots={NO_LOTS}
                uomCode={uomCode ?? ''}
                canLink={false}
                requestLabel={t.requestFile}
                staged={{ files: staged.files, lotIds: NO_LOTS, onRemove: staged.remove }}
                action={
                  <DirectAttachButton
                    onPick={staged.add}
                    disabled={isSending || staged.uploading}
                  />
                }
              />
            </div>

            <SaveErrorBanner error={saveError} />
          </div>

          <div className="parts-iqc-footer parts-iqc-drawer-footer">
            <Button
              variant="text"
              leadingIcon={<Icon name="undo" />}
              disabled={history.past.length === 0 || isSending}
              onClick={undo}
            >
              {tIqc.footer.undo}
            </Button>
            <IconButton
              className="parts-iqc-redo"
              aria-label={tIqc.footer.redo}
              icon="redo"
              disabled={history.future.length === 0 || isSending}
              onClick={redo}
            />
            <span className="parts-iqc-footer-gap" />
            <Button variant="text" disabled={isSending} onClick={clearForm}>
              {tIqc.footer.clear}
            </Button>
            <Button variant="outlined" disabled={isSending} onClick={requestClose}>
              {td.cancel}
            </Button>
            <Button
              variant="outlined"
              className="iqc-result-draft"
              loading={(isSending || staged.uploading) && intent === 'draft'}
              disabled={draftBlocked}
              onClick={() => void submit('draft')}
            >
              {tDraft.save}
            </Button>
            <Button
              variant={canConfirm ? 'outlined' : 'filled'}
              className="parts-iqc-submit"
              loading={(isSending || staged.uploading) && intent === 'submit'}
              disabled={submitBlocked}
              title={submitTitle}
              onClick={() => void submit('submit')}
            >
              {td.save}
            </Button>
            {canConfirm ? (
              <Button
                variant="filled"
                className="iqc-result-confirm"
                loading={(isSending || staged.uploading) && intent === 'confirm'}
                disabled={submitBlocked}
                title={submitTitle}
                onClick={() => void submit('confirm')}
              >
                {messages.iqcInboundLot.confirm.open}
              </Button>
            ) : null}
          </div>
        </div>
      </Dialog>
      {asking && (
        <Dialog
          className="dialog-icon-undo"
          open
          size="sm"
          showCloseButton={false}
          closeOnBackdropClick={false}
          title={leave.title}
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button variant="outlined" onClick={() => setAsking(false)}>
                {leave.keep}
              </Button>
              <Button
                onClick={() => {
                  setAsking(false);
                  onClose();
                }}
              >
                {leave.confirm}
              </Button>
            </>
          }
        >
          <p className="dialog-text">{leave.body}</p>
        </Dialog>
      )}
    </>
  );
};
