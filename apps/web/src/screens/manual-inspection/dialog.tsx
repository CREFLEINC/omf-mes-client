import { Button, Dialog, IconButton, TextField, useToast } from '@crefle/web-ui';
import type {
  ManualInspectionRequest,
  ManualInspectionUpdate,
  components,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { DatePicker } from '../../patterns/date-picker';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { DialogWidthGrip } from '../../patterns/dialog-width-grip';
import { ItemSelect } from '../../patterns/item-select';
import { SaveErrorBanner } from '../../patterns/master';
import { PartnerSelect } from '../../patterns/partner-select';
import { plantNowLocal, PLANT_UTC_OFFSET, toPlantDateTimeParts } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { useSession } from '../../patterns/session';
import { TimeField, type TimeFieldLabels } from '../../patterns/time-field';
import { PlanViewLauncher } from '../iqc-inspection/plan-view-launcher';
import { DirectAttachButton } from '../parts-iqc-inspection/inbound-attachments';
import { CODE_GROUPS, toCodeOptions } from '../pqc-inspection/code-options';
import { toConfirmBlockedReason } from '../pqc-inspection/confirm-gate';
import {
  EMPTY_MEASUREMENT_DRAFT,
  hasValueError,
  toMeasurementDrafts,
  toMeasurementInputs,
  withJudgment,
  withMeasuredValue,
  type MeasurementDrafts,
} from '../pqc-inspection/measurement-draft';
import { toMeasurementRows } from '../pqc-inspection/measurement-rows';
import { useCodeValues, useInspectionItemSpecs, useUoms } from '../pqc-inspection/queries';
import {
  EMPTY_QUANTITY_DRAFT,
  hasQuantityError,
  toSendableNumber,
  toTotals,
  validateQuantities,
  type QuantityDraft,
} from '../pqc-inspection/quantity-draft';
import { PqcWebSteps } from '../pqc-panel/web-steps';
import { useItem } from '../production-result/flow-queries';
import { useWorkOrder } from '../production-result/queries';
import {
  hasInvalidXrf,
  xrfFormOf,
  xrfMeasurementsOf,
  xrfPartsOfSpecs,
  xrfSummaryOf,
  type XrfForm,
} from '../parts-iqc-inspection/xrf';
import {
  type ManualInspectionType,
  createManualInspection,
  findLotByNo,
  findWorkOrderByNo,
  IQC_TYPE,
  PQC_TYPE,
  updateManualInspection,
  uploadResultFiles,
  useManualPlan,
  useProcessOptions,
  useProductionLineOptions,
  useRefreshInspectionLists,
} from './queries';
import {
  EMPTY_TARGET,
  targetBodyOf,
  targetProblemOf,
  toPositiveNumber,
  type TargetForm,
} from './target-form';

type Measurement = components['schemas']['InspectionMeasurement'];
type ResultSummary = components['schemas']['InspectionRequestResultSummary'];

const t = messages.manualInspection.dialog;
const tIqc = messages.partsIqcInspection;
const tPqc = messages.pqcInspection;
const leave = messages.common.unsavedLeave;

const TIME_LABELS: TimeFieldLabels = {
  field: tIqc.lot.inspectedTime,
  hourList: tIqc.lot.inspectedHour,
  minuteList: tIqc.lot.inspectedMinute,
  hourHead: tIqc.lot.hourHead,
  minuteHead: tIqc.lot.minuteHead,
  placeholder: tIqc.lot.timePlaceholder,
};

const toOffset = (local: string): string => `${local}:00${PLANT_UTC_OFFSET}`;

export interface ManualEditing {
  request: ManualInspectionRequest;
  result: ResultSummary;
  measurements: readonly Measurement[];
  remarks: string;
}

export interface ManualInspectionDialogProps {
  inspectionTypeCode: ManualInspectionType;
  editing: ManualEditing | null;
  onClose: () => void;
  onSaved: (inspectionRequestId: number) => void;
}

const targetOf = (editing: ManualEditing | null): TargetForm =>
  editing === null
    ? EMPTY_TARGET
    : {
        lot:
          editing.request.lotId == null
            ? null
            : {
                lotId: editing.request.lotId,
                lotNo: editing.request.lotNo ?? '',
                itemId: editing.request.itemId,
                qty: editing.request.targetQty,
                workOrderId: editing.request.workOrderId ?? null,
              },
        itemId: editing.request.itemId,
        processId: editing.request.processId ?? null,
        workOrderNo: '',
        workOrderId: editing.request.workOrderId ?? null,
        productionLineId: editing.request.productionLineId ?? null,
        supplierId: editing.request.supplierId ?? null,
        targetQty: String(editing.request.targetQty),
      };

const inspectedAtOf = (editing: ManualEditing | null): string => {
  if (editing === null) return plantNowLocal();
  const parts = toPlantDateTimeParts(editing.result.inspectedAt);
  return parts === null ? plantNowLocal() : `${parts.date}T${parts.time}`;
};

const draftOf = (editing: ManualEditing | null): QuantityDraft =>
  editing === null
    ? EMPTY_QUANTITY_DRAFT
    : {
        accepted: String(editing.result.acceptedQty),
        rejected: String(editing.result.rejectedQty),
        held: String(editing.result.heldQty),
      };

export const ManualInspectionDialog = ({
  inspectionTypeCode,
  editing,
  onClose,
  onSaved,
}: ManualInspectionDialogProps) => {
  const { client } = useApiClient();
  const { session } = useSession();
  const toast = useToast();
  const refreshLists = useRefreshInspectionLists();
  const isPqc = inspectionTypeCode === PQC_TYPE;
  const isIqc = inspectionTypeCode === IQC_TYPE;

  const [target, setTarget] = useState<TargetForm>(() => targetOf(editing));
  const linkedWorkOrder = useWorkOrder(
    isPqc && target.workOrderNo === '' ? target.workOrderId : null,
  );
  const [inspectedAt, setInspectedAt] = useState(() => inspectedAtOf(editing));
  const [draft, setDraft] = useState<QuantityDraft>(() => draftOf(editing));
  const [judgment, setJudgment] = useState(editing?.result.overallJudgmentCode ?? '');
  const [remarks, setRemarks] = useState(editing?.remarks ?? '');
  const [files, setFiles] = useState<File[]>([]);
  const [lotNo, setLotNo] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [sending, setSending] = useState(false);
  const [saveError, setSaveError] = useState<ReturnType<typeof toApiError> | null>(null);
  const [asking, setAsking] = useState(false);
  const touched = useRef(false);

  const sameTarget =
    editing !== null &&
    target.itemId === editing.request.itemId &&
    target.processId === (editing.request.processId ?? null);
  const searched = useManualPlan(
    inspectionTypeCode,
    sameTarget ? null : target.itemId,
    target.processId,
  );
  const plan = sameTarget ? null : (searched.data ?? null);
  const planVersionId = sameTarget
    ? (editing.request.inspectionPlanVersionId ?? null)
    : (plan?.inspectionPlanVersionId ?? null);
  const specs = useInspectionItemSpecs(planVersionId);
  const rows = toMeasurementRows(specs.data ?? [], sameTarget ? [...editing.measurements] : []);
  const xrfParts = xrfPartsOfSpecs(specs.data ?? []);
  const [drafts, setDrafts] = useState<MeasurementDrafts>({});
  const [xrf, setXrf] = useState<XrfForm>({});
  const [draftsFor, setDraftsFor] = useState<number | null>(null);
  if (specs.data !== undefined && draftsFor !== planVersionId) {
    setDraftsFor(planVersionId);
    setDrafts(toMeasurementDrafts(rows));
    setXrf(xrfFormOf(sameTarget ? editing.measurements : []));
  }

  const item = useItem(target.itemId);
  const uoms = useUoms();
  const uomId = item.data?.baseUomId ?? editing?.request.uomId ?? null;
  const uomCodeOf = (id: number | null): string | null =>
    id === null ? null : (uoms.data?.find((uom) => uom.uomId === id)?.uomCode ?? null);
  const uomCode = uomCodeOf(uomId);
  const processes = useProcessOptions();
  const lines = useProductionLineOptions();
  const judgmentOptions = toCodeOptions(useCodeValues(CODE_GROUPS.overallJudgment).data ?? []);
  const itemJudgmentOptions = toCodeOptions(
    useCodeValues(CODE_GROUPS.measurementJudgment).data ?? [],
  );

  const inspectedQty = toPositiveNumber(target.targetQty) ?? 0;
  const touch = (): void => {
    touched.current = true;
  };
  const changeTarget = (next: Partial<TargetForm>): void => {
    touch();
    setTarget((current) => ({ ...current, ...next }));
  };
  const changeQty = (raw: string): void => {
    changeTarget({ targetQty: raw });
    setDraft((current) =>
      current.rejected.trim() === '' && current.held.trim() === ''
        ? { ...current, accepted: raw.trim() }
        : current,
    );
  };

  const findLot = async (): Promise<void> => {
    const no = lotNo.trim();
    if (no === '' || finding) return;
    setFinding(true);
    setLookupError(null);
    try {
      const lot = await findLotByNo(client, no);
      if (lot === null) {
        setLookupError(t.lotNotFound);
        return;
      }
      setLotNo('');
      changeTarget({
        lot,
        itemId: lot.itemId,
        ...(isPqc && lot.workOrderId !== null
          ? { workOrderId: lot.workOrderId, workOrderNo: '' }
          : {}),
      });
      if (target.targetQty.trim() === '') changeQty(String(lot.qty));
    } catch {
      setLookupError(t.lotFailed);
    } finally {
      setFinding(false);
    }
  };

  const findWorkOrder = async (): Promise<void> => {
    const no = target.workOrderNo.trim();
    if (no === '') {
      changeTarget({ workOrderId: null });
      return;
    }
    setFinding(true);
    setLookupError(null);
    try {
      const found = await findWorkOrderByNo(client, no);
      if (found === 'not-found') setLookupError(t.workOrderNotFound);
      else if (found === 'ambiguous') setLookupError(t.workOrderAmbiguous);
      else changeTarget({ workOrderId: found.id });
    } catch {
      setLookupError(t.findFailed);
    } finally {
      setFinding(false);
    }
  };

  const findRow = (key: string) => rows.find((row) => row.key === key);
  const changeValue = (key: string, value: string): void => {
    touch();
    setDrafts((current) => ({
      ...current,
      [key]: withMeasuredValue(findRow(key), current[key] ?? EMPTY_MEASUREMENT_DRAFT, value),
    }));
  };
  const changeItemJudgment = (key: string, next: string): void => {
    touch();
    setDrafts((current) => ({
      ...current,
      [key]: withJudgment(findRow(key), current[key] ?? EMPTY_MEASUREMENT_DRAFT, next),
    }));
  };

  const problem = targetProblemOf(inspectionTypeCode, target);
  const problemText =
    problem === 'item'
      ? t.itemRequired
      : problem === 'process'
        ? t.processRequired
        : problem === 'qty'
          ? t.qtyRequired
          : problem === 'workOrder'
            ? t.workOrderNotFound
            : null;
  const xrfMissing = xrfSummaryOf(xrfParts, xrf).missing > 0;
  const blockedReason =
    problemText ??
    (xrfMissing ? messages.partsIqcInspection.xrf.confirmMissing : null) ??
    toConfirmBlockedReason({
      isConfirmed: false,
      canInputInspection: true,
      totals: toTotals(draft, inspectedQty),
      judgment,
      isAllJudged: true,
    });
  const blocked =
    sending ||
    finding ||
    blockedReason !== null ||
    uomId === null ||
    inspectedAt === '' ||
    hasQuantityError(validateQuantities(draft)) ||
    hasValueError(rows, drafts) ||
    hasInvalidXrf(xrf);

  const requestClose = (): void => {
    if (sending) return;
    if (touched.current || files.length > 0) setAsking(true);
    else onClose();
  };

  const submit = async (): Promise<void> => {
    if (blocked || target.itemId === null || uomId === null) return;
    setSending(true);
    setSaveError(null);
    const at = toOffset(inspectedAt);
    const measurements = [
      ...toMeasurementInputs(rows, drafts, at),
      ...xrfMeasurementsOf(xrfParts, xrf, at),
    ];
    const body: ManualInspectionUpdate = {
      itemId: target.itemId,
      targetQty: inspectedQty,
      uomId,
      inspectedQty,
      acceptedQty: toSendableNumber(draft.accepted),
      rejectedQty: toSendableNumber(draft.rejected),
      heldQty: toSendableNumber(draft.held),
      overallJudgmentCode: judgment,
      inspectedAt: at,
      ...targetBodyOf(inspectionTypeCode, target),
      ...(planVersionId === null ? {} : { inspectionPlanVersionId: planVersionId }),
      ...(measurements.length === 0 ? {} : { measurements }),
      ...(remarks.trim() === '' ? {} : { remarks: remarks.trim() }),
    };
    try {
      const saved =
        editing === null
          ? await createManualInspection(client, { ...body, inspectionTypeCode })
          : await updateManualInspection(
              client,
              editing.request.inspectionRequestId,
              editing.request.versionNo ?? 0,
              { ...body, inspectionTypeCode },
            );
      const uploaded = await uploadResultFiles(
        client,
        saved.results?.[0]?.inspectionResultId ?? null,
        files,
      );
      await refreshLists();
      toast.show(
        uploaded
          ? { variant: 'success', description: editing === null ? t.created : t.updated }
          : { variant: 'error', description: t.attachFailed },
      );
      onSaved(saved.inspectionRequestId);
    } catch (error) {
      setSaveError(toApiError(error));
      void refreshLists();
    } finally {
      setSending(false);
    }
  };

  const [inspectedDate = '', inspectedTimeRaw = ''] = inspectedAt.split('T');
  const inspectedTime = inspectedTimeRaw.slice(0, 5);
  const changeInspectedAt = (date: string, time: string): void => {
    touch();
    setInspectedAt(date === '' ? '' : `${date}T${time === '' ? '00:00' : time}`);
  };

  const ids = {
    lot: useId(),
    item: useId(),
    process: useId(),
    workOrder: useId(),
    line: useId(),
    supplier: useId(),
    qty: useId(),
    date: useId(),
    remarks: useId(),
    target: useId(),
  };
  const label = (htmlFor: string, text: string) => <label htmlFor={htmlFor}>{text}</label>;
  const required = 'manual-insp-input is-required';
  const optional = 'manual-insp-input';

  const planText =
    planVersionId === null
      ? target.itemId === null || (isPqc && target.processId === null)
        ? isPqc
          ? t.planNeedsProcess
          : t.planNeedsTarget
        : searched.isFetching
          ? t.planLoading
          : t.noPlan
      : plan === null
        ? String(planVersionId)
        : `${plan.planCode} ${messages.iqcInspection.detail.planVersion(plan.planVersion)}`;

  const cells: DetailHeadCell[] = [
    {
      key: 'lot',
      label: label(ids.lot, t.lot),
      size: 'wide',
      valueClassName: optional,
      value:
        target.lot === null ? (
          <>
            <TextField
              id={ids.lot}
              placeholder={t.lotPlaceholder}
              value={lotNo}
              readOnly={finding}
              onChange={(event) => setLotNo(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                void findLot();
              }}
            />
            <Button
              variant="outlined"
              size="sm"
              disabled={finding || lotNo.trim() === ''}
              onClick={() => void findLot()}
            >
              {t.lotFind}
            </Button>
          </>
        ) : (
          <span className="manual-insp-lot">
            <span id={ids.lot}>{target.lot.lotNo}</span>
            <IconButton
              size="sm"
              icon="close"
              aria-label={t.lotClear}
              onClick={() => changeTarget({ lot: null })}
            />
          </span>
        ),
    },
    {
      key: 'item',
      label: label(ids.item, t.item),
      size: 'wide',
      valueClassName: required,
      value: (
        <ItemSelect
          id={ids.item}
          disabled={target.lot !== null}
          value={target.itemId === null ? '' : String(target.itemId)}
          onChange={(value) => changeTarget({ itemId: value === '' ? null : Number(value) })}
        />
      ),
    },
    ...(isPqc
      ? [
          {
            key: 'process',
            label: label(ids.process, t.process),
            valueClassName: required,
            value: (
              <Select
                id={ids.process}
                value={target.processId === null ? '' : String(target.processId)}
                options={processes.data ?? []}
                onChange={(value) =>
                  changeTarget({ processId: value === '' ? null : Number(value) })
                }
              />
            ),
          },
          {
            key: 'workOrder',
            label: label(ids.workOrder, t.workOrder),
            valueClassName: optional,
            value: (
              <TextField
                id={ids.workOrder}
                placeholder={t.workOrderPlaceholder}
                value={
                  target.workOrderNo === ''
                    ? (linkedWorkOrder.data?.workOrderNo ?? '')
                    : target.workOrderNo
                }
                onChange={(event) =>
                  changeTarget({ workOrderNo: event.target.value, workOrderId: null })
                }
                onBlur={() => void findWorkOrder()}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  void findWorkOrder();
                }}
              />
            ),
          },
          {
            key: 'line',
            label: label(ids.line, t.productionLine),
            valueClassName: optional,
            value: (
              <Select
                id={ids.line}
                value={target.productionLineId === null ? '' : String(target.productionLineId)}
                options={[{ value: '', label: t.none }, ...(lines.data ?? [])]}
                onChange={(value) =>
                  changeTarget({ productionLineId: value === '' ? null : Number(value) })
                }
              />
            ),
          },
        ]
      : []),
    ...(isIqc
      ? [
          {
            key: 'supplier',
            label: label(ids.supplier, t.supplier),
            valueClassName: optional,
            value: (
              <PartnerSelect
                id={ids.supplier}
                roleTypeCode="SUPPLIER"
                leadingOptions={[{ value: '', label: t.none }]}
                value={target.supplierId === null ? '' : String(target.supplierId)}
                onChange={(value) =>
                  changeTarget({ supplierId: value === '' ? null : Number(value) })
                }
              />
            ),
          },
        ]
      : []),
    {
      key: 'qty',
      label: label(ids.qty, t.targetQty),
      valueClassName: required,
      value: (
        <>
          <TextField
            id={ids.qty}
            inputMode="decimal"
            value={target.targetQty}
            onChange={(event) => changeQty(event.target.value)}
          />
          <span className="manual-insp-uom">{uomCode ?? ''}</span>
        </>
      ),
    },
    {
      key: 'plan',
      label: t.plan,
      size: 'wide',
      valueClassName: 'detail-head-action',
      value: (
        <>
          <span>{planText}</span>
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
    {
      key: 'inspector',
      label: tIqc.target.inspector,
      value: session?.worker?.workerName ?? '-',
    },
    {
      key: 'inspectedAt',
      label: label(ids.date, tIqc.lot.inspectedAt),
      size: 'wide',
      valueClassName: `${required} manual-insp-when`,
      value: (
        <>
          <DatePicker
            id={ids.date}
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

  const title =
    editing === null ? t.createTitle(inspectionTypeCode) : t.editTitle(inspectionTypeCode);

  return (
    <>
      <Dialog
        open
        size="lg"
        className="iqc-result-dialog pqc-result-dialog manual-insp-dialog"
        closeOnBackdropClick={false}
        showCloseButton={false}
        aria-label={title}
        onClose={requestClose}
      >
        <DialogWidthGrip
          label={tIqc.dialog.widthGrip}
          storageKey="omf-mes:manual-inspection-dialog:width"
        />
        <div className="parts-iqc-form iqc-result-form is-single">
          <div className="iqc-result-input iqc-result-single">
            <section className="iqc-result-card" aria-labelledby={ids.target}>
              <div className="iqc-result-sec-head">
                <h3 id={ids.target} className="parts-iqc-sub-title">
                  {title}
                </h3>
                <span className="manual-insp-note">{t.note}</span>
              </div>
              <DetailHead label={t.target} className="iqc-result-target" cells={cells} />
              {lookupError === null ? null : (
                <p className="field-error manual-insp-error" role="alert">
                  {lookupError}
                </p>
              )}
            </section>

            <PqcWebSteps
              rows={rows}
              drafts={drafts}
              onValueChange={changeValue}
              onItemJudgmentChange={changeItemJudgment}
              xrf={{
                parts: xrfParts,
                form: xrf,
                onChange: (next) => {
                  touch();
                  setXrf(next);
                },
              }}
              itemJudgmentOptions={itemJudgmentOptions}
              uomCodeOf={uomCodeOf}
              itemsLoading={specs.isFetching}
              inspectionPlanVersionId={planVersionId}
              inspectedQty={inspectedQty}
              inspectionRound={null}
              uomCode={uomCode}
              draft={draft}
              onChange={(next) => {
                touch();
                setDraft(next);
              }}
              fieldErrors={{}}
              showErrors
              judgmentOptions={judgmentOptions}
              judgment={judgment}
              onJudgmentChange={(code) => {
                touch();
                setJudgment(code);
              }}
              isLocked={false}
              judgmentBelow={
                <div className="field-cell pqc-web-remarks-field">
                  <span className="field-label">
                    <label htmlFor={ids.remarks}>{t.remarks}</label>
                  </span>
                  <TextField
                    id={ids.remarks}
                    fullWidth
                    placeholder={t.remarksPlaceholder}
                    value={remarks}
                    onChange={(event) => {
                      touch();
                      setRemarks(event.target.value);
                    }}
                  />
                </div>
              }
            />

            <div className="iqc-result-card manual-insp-files">
              <div className="detail-section-head">
                <h3>{messages.iqcInboundLot.attachments.tableTitle}</h3>
                <span className="detail-section-count">{files.length}</span>
                <DirectAttachButton
                  onPick={(picked) => setFiles((current) => [...current, ...picked])}
                  disabled={sending}
                />
              </div>
              {files.length === 0 ? null : (
                <ul className="manual-insp-file-list">
                  {files.map((file, index) => (
                    <li key={`${file.name}-${String(index)}`}>
                      <span>{file.name}</span>
                      <IconButton
                        size="sm"
                        icon="close"
                        aria-label={t.fileRemove}
                        onClick={() =>
                          setFiles((current) => current.filter((_, at) => at !== index))
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <SaveErrorBanner error={saveError} />
          </div>

          <div className="parts-iqc-footer parts-iqc-drawer-footer">
            <span className="parts-iqc-footer-gap" />
            <Button variant="outlined" disabled={sending} onClick={requestClose}>
              {t.cancel}
            </Button>
            <Button
              variant="filled"
              className="parts-iqc-submit"
              loading={sending}
              disabled={blocked}
              title={blockedReason ?? undefined}
              onClick={() => void submit()}
            >
              {editing === null ? t.create : t.save}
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
