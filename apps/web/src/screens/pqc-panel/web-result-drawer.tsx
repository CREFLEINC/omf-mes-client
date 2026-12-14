import { Button, Chip, DatePicker, Dialog, Icon, IconButton, TextField } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { FitLine } from '../../patterns/fit-line';
import { InfoTip } from '../../patterns/info-tip';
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
import { historyReducer, startHistory, type FormHistory } from '../parts-iqc-inspection/form-state';
import {
  DirectAttachButton,
  InboundAttachmentTable,
  useLotAttachments,
  useStagedAttachments,
} from '../parts-iqc-inspection/inbound-attachments';
import type { CodeOption } from '../pqc-inspection/code-options';
import { toConfirmBlockedReason } from '../pqc-inspection/confirm-gate';
import { EMPTY_COVERAGE_DRAFT } from '../pqc-inspection/coverage';
import { settleDisposition, type DispositionState } from '../pqc-inspection/disposition';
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
  toMicro,
  toSendableNumber,
  toTotals,
  validateQuantities,
  type QuantityDraft,
} from '../pqc-inspection/quantity-draft';
import type { InspectionRequestDetail } from '../pqc-inspection/types';
import { useItem } from '../production-result/flow-queries';
import { useWorkOrder } from '../production-result/queries';
import type { InspectionResultResponse } from './queries';
import { PqcWebSteps } from './web-steps';

type InspectionResultCreate = components['schemas']['InspectionResultCreate'];

const t = messages.pqcInspectionRegister.web;
const leave = messages.common.unsavedLeave;
const tPqc = messages.pqcInspection;
const tIqc = messages.partsIqcInspection;
const td = messages.iqcInboundLot.drawer;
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
  judgment: string;
  disposition: DispositionState;
  remarks: string;
}

const toOffset = (local: string): string => `${local}:00${PLANT_UTC_OFFSET}`;

const NO_LOTS: [] = [];

const newDraftOf = (targetQty: number): QuantityDraft =>
  targetQty > 0 ? { ...EMPTY_QUANTITY_DRAFT, accepted: String(targetQty) } : EMPTY_QUANTITY_DRAFT;

const blankRowsOf = (rows: readonly MeasurementRow[]): MeasurementRow[] =>
  rows.map((row) => ({ ...row, measured: null }));

export interface PqcWebResultDrawerProps {
  target: InspectionRequestDetail;
  planVersion: PlanVersionView | null;
  editing: InspectionResultResponse | null;
  round: number;
  rows: MeasurementRow[];
  itemsLoading: boolean;
  itemJudgmentOptions: CodeOption[];
  judgmentOptions: CodeOption[];
  uomCodeOf: (uomId: number | null) => string | null;
  isSending: boolean;
  fieldErrors: Record<string, string>;
  saveError: Parameters<typeof SaveErrorBanner>[0]['error'];
  onSubmit: (body: InspectionResultCreate) => void;
  onDirtyChange: (dirty: boolean) => void;
  onClose: () => void;
}

export const PqcWebResultDrawer = ({
  target,
  planVersion,
  editing,
  round,
  rows,
  itemsLoading,
  itemJudgmentOptions,
  judgmentOptions,
  uomCodeOf,
  isSending,
  fieldErrors,
  saveError,
  onSubmit,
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
        judgment: '',
        disposition: null,
        remarks: '',
      };
    }
    const saved = toPlantDateTimeParts(editing.inspectedAt);
    const rejected = String(editing.rejectedQty);
    return {
      inspectedAt: saved === null ? plantNowLocal() : `${saved.date}T${saved.time}`,
      draft: { accepted: String(editing.acceptedQty), rejected, held: String(editing.heldQty) },
      drafts: toMeasurementDrafts(rows),
      judgment: editing.overallJudgmentCode ?? '',
      disposition: settleDisposition(null, toMicro(rejected)),
      remarks: editing.remarks ?? '',
    };
  });
  const inspectedQty = editing === null ? target.targetQty : editing.inspectedQty;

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
  const dirty = JSON.stringify(form) !== JSON.stringify(initial) || staged.files.length > 0;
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
    change((current) => ({
      ...current,
      draft: next,
      disposition: settleDisposition(current.disposition, toMicro(next.rejected)),
    }));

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
      judgment: '',
      disposition: null,
      remarks: '',
    }));

  const requestFiles = useLotAttachments(target.inspectionRequestId, NO_LOTS);
  const hasFile =
    (!requestFiles.isPending && requestFiles.rows.length > 0) || staged.files.length > 0;
  const allJudged = isAllJudged(rows, form.drafts);
  const blockedReason = toConfirmBlockedReason({
    isConfirmed: false,
    canInputInspection: true,
    totals: toTotals(form.draft, inspectedQty),
    judgment: form.judgment,
    isAllJudged: allJudged,
    hasFile,
  });
  const submitBlocked =
    isSending ||
    staged.uploading ||
    form.inspectedAt === '' ||
    blockedReason !== null ||
    hasQuantityError(validateQuantities(form.draft)) ||
    hasValueError(rows, form.drafts);

  const submit = async (): Promise<void> => {
    if (submitBlocked) return;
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
        remarks: form.remarks,
        statusCode: RESULT_STATUS.draft,
        coverage: EMPTY_COVERAGE_DRAFT,
        measurements: toMeasurementInputs(rows, form.drafts, inspectedAt),
      }),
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

  const facts: { key: string; label: string; value: ReactNode }[] = [
    {
      key: 'itemCode',
      label: t.summary.itemCode,
      value: <span className="parts-iqc-fact-key">{itemCode ?? empty}</span>,
    },
    { key: 'itemName', label: t.summary.itemName, value: <FitLine text={itemName ?? empty} /> },
    {
      key: 'plan',
      label: tIqc.target.plan,
      value: (
        <span className="parts-iqc-plan-cell">
          {planVersionId === null
            ? t.summary.noPlan
            : planVersion === null
              ? empty
              : `${planVersion.planCode} · ${messages.iqcInspection.detail.planVersion(planVersion.planVersion)}`}
          {planVersionId !== null && (
            <PlanViewLauncher
              size="sm"
              inspectionPlanVersionId={planVersionId}
              label={messages.iqcInspection.detail.openPlan}
            />
          )}
        </span>
      ),
    },
    ...(condition === null
      ? []
      : [{ key: 'condition', label: tIqc.target.condition, value: condition }]),
    { key: 'inspector', label: tIqc.target.inspector, value: session?.worker?.workerName ?? '-' },
  ];
  const received: typeof facts = [
    { key: 'workOrder', label: t.summary.workOrder, value: workOrder.data?.workOrderNo ?? empty },
    { key: 'requestNo', label: t.summary.inspectionRequestNo, value: target.inspectionRequestNo },
    { key: 'targetQty', label: t.summary.targetQty, value: targetQty },
    {
      key: 'requestedAt',
      label: t.summary.requestedAt,
      value: formatPlantDateTime(target.requestedAt) ?? target.requestedAt,
    },
  ];
  const targetRows = [...facts.slice(0, 2), ...received, ...facts.slice(2)];
  const targetId = useId();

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
        <div className="parts-iqc-form iqc-result-form">
          <div className="iqc-result-panes">
            <div className="iqc-result-ref">
              <section className="iqc-result-sec" aria-labelledby={targetId}>
                <div className="iqc-result-sec-head">
                  <h3 id={targetId} className="parts-iqc-sub-title">
                    {tIqc.target.heading}
                  </h3>
                  <Chip size="sm" status="info">
                    {messages.iqcInboundLot.results.seq(round)}
                  </Chip>
                </div>
                <dl className="iqc-result-kv">
                  {targetRows.map((fact) => (
                    <Fragment key={fact.key}>
                      <dt>{fact.label}</dt>
                      <dd>{fact.value}</dd>
                    </Fragment>
                  ))}
                </dl>
              </section>
            </div>

            <div className="iqc-result-input">
              <PqcWebSteps
                rows={rows}
                drafts={form.drafts}
                onValueChange={changeValue}
                onItemJudgmentChange={changeItemJudgment}
                itemJudgmentOptions={itemJudgmentOptions}
                uomCodeOf={uomCodeOf}
                itemsLoading={itemsLoading}
                inspectionPlanVersionId={planVersionId}
                inspectedQty={inspectedQty}
                inspectionRound={null}
                uomCode={uomCode}
                draft={form.draft}
                onChange={changeDraft}
                fieldErrors={fieldErrors}
                showErrors
                judgmentOptions={judgmentOptions}
                judgment={form.judgment}
                onJudgmentChange={(code) => change((current) => ({ ...current, judgment: code }))}
                disposition={form.disposition}
                onDispositionChange={(choice) =>
                  change((current) => ({ ...current, disposition: choice }))
                }
                isLocked={false}
                inspectedAtField={
                  <div className="field-cell date-time-field">
                    <label className="field-label" htmlFor={inspectedAtId}>
                      {tIqc.lot.inspectedAt}
                      <span className="required-mark" aria-hidden="true">
                        {' *'}
                      </span>
                    </label>
                    <div className="date-time-field-controls">
                      <DatePicker
                        id={inspectedAtId}
                        value={inspectedDate === '' ? null : inspectedDate}
                        onChange={(next) => changeInspectedAt(next, inspectedTime)}
                      />
                      <TimeField
                        labels={TIME_LABELS}
                        hour={inspectedTime.slice(0, 2)}
                        minute={inspectedTime.slice(3, 5)}
                        disabled={false}
                        invalid={false}
                        onChange={(hour, minute) =>
                          changeInspectedAt(inspectedDate, `${hour}:${minute}`)
                        }
                      />
                    </div>
                  </div>
                }
                beforeJudgment={
                  <section className="iqc-result-sec">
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
                  </section>
                }
                judgmentBelow={
                  planVersionId === null ? (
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
                  ) : !allJudged && hasFile ? (
                    <p
                      className="iqc-inspection-action-note attach-confirm-note"
                      data-tone="info"
                      role="status"
                    >
                      <Icon name="info" size={16} aria-hidden />
                      {t.fileUnlocked}
                    </p>
                  ) : undefined
                }
              />

              <SaveErrorBanner error={saveError} />
            </div>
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
              variant="filled"
              className="parts-iqc-submit"
              loading={isSending || staged.uploading}
              disabled={submitBlocked}
              title={blockedReason ?? undefined}
              onClick={() => void submit()}
            >
              {td.save}
            </Button>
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
