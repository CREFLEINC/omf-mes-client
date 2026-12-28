import { AlertBanner, Button, Chip, Dialog, Icon, IconButton, TextField } from '@crefle/web-ui';
import type {
  components,
  InspectionLotForward,
  InspectionResultSummaryForward,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useReducer, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { DatePicker } from '../../patterns/date-picker';
import {
  DefectReasonRows,
  hasIncompleteDefectRow,
  sameDefectRows,
  toDefectInputs,
  toDefectRows,
  useDefectChoices,
  type DefectRowDraft,
} from '../../patterns/defect-reason-rows';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { DialogWidthGrip } from '../../patterns/dialog-width-grip';
import { FitLine } from '../../patterns/fit-line';
import { runRequest } from '../../patterns/request';
import { InfoTip } from '../../patterns/info-tip';
import { InspectionGuideNotice } from '../../patterns/inspection-guide';
import { itemSpecCell } from '../../patterns/item-spec';
import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { plantNowLocal, PLANT_UTC_OFFSET, toPlantDateTimeParts } from '../../patterns/plant-time';
import { useSession } from '../../patterns/session';
import { TimeField } from '../../patterns/time-field';
import { useInspectionItemSpecs, useMeasurements } from '../iqc-inspection/queries';
import { useUomLookup } from '../iqc-inspection/uom-lookup';
import {
  emptyForm,
  historyReducer,
  numberOf,
  sameForm,
  startHistory,
  withValue,
  withMeasurementEdits,
  type FormSnapshot,
  type PartsIqcForm,
} from '../parts-iqc-inspection/form-state';
import {
  DirectAttachButton,
  InboundAttachmentTable,
  useStagedAttachments,
} from '../parts-iqc-inspection/inbound-attachments';
import { PlanNote, TIME_LABELS } from '../parts-iqc-inspection/inspection-detail';
import {
  acceptanceOf,
  kindOf,
  defectItemCountOf,
  suggestedJudgmentOf,
  type JudgmentInput,
} from '../parts-iqc-inspection/judgment';
import { overriddenLotsOf } from '../parts-iqc-inspection/lot-judgment';
import { splitJudgmentReason, withJudgmentReason } from '../parts-iqc-inspection/judgment-reason';
import { LotMatchField } from '../parts-iqc-inspection/lot-match-field';
import {
  judgmentInputOf as sharedJudgmentInputOf,
  measurementsOf as sharedMeasurementsOf,
  restoreMeasured,
} from '../parts-iqc-inspection/measurement-inputs';
import { isManualDimension, MeasurementTable } from '../parts-iqc-inspection/measurement-table';
import { DrawingImages, PlanDialog } from '../parts-iqc-inspection/plan-dialog';
import { useDrawings, useInspectionPlan, usePlanVersion } from '../parts-iqc-inspection/queries';
import { ReinspectionReasonField } from '../parts-iqc-inspection/reinspection-reason-field';
import { VerdictButtons } from '../parts-iqc-inspection/verdict-buttons';
import {
  hasInvalidXrf,
  withXrfJudgment,
  xrfExceededPartCount,
  xrfJudgmentOf,
  xrfMeasurementsOf,
  xrfPartOf,
  xrfSummaryOf,
} from '../parts-iqc-inspection/xrf';
import { useXrfReports } from '../parts-iqc-inspection/xrf-report';
import { XrfSection } from '../parts-iqc-inspection/xrf-section';
import { JudgmentChange } from './judgment-change';
import { SerialJudgments } from './serial-judgments';
import { toSerialInputs, type SerialRow } from './serials';
import { ruleCodeOf, type PickedLotView } from './shipment-oqc';
import { LotJudgmentChip } from './shipment-oqc-parts';
import { useSaveShipmentResult, type SaveShipmentResultVariables } from './shipment-oqc-queries';

type ItemSpec = components['schemas']['InspectionItemSpec'];
type PlanVersion = components['schemas']['InspectionPlanVersion'];
type MeasurementInput = components['schemas']['InspectionMeasurementInput'];
type Measured = components['schemas']['InspectionMeasurement'];

const s = messages.oqcInspection.shipment;
const leave = messages.common.unsavedLeave;
const d = s.drawer;
const t = messages.partsIqcInspection;

export const SHIPMENT_JUDGMENTS = ['ACCEPTED', 'REJECTED', 'HELD'] as const;

const toOffset = (local: string): string => `${local}:00${PLANT_UTC_OFFSET}`;

export interface ShipmentResultDrawerProps {
  inspectionRequestId: number;
  itemId: number;
  itemParts: { code: string; name: string } | null;
  uomId: number;
  uomCode: string;
  planVersionId: number | null | undefined;
  views: readonly PickedLotView[];
  results: readonly InspectionResultSummaryForward[];
  editing: InspectionResultSummaryForward | null;
  seqNo: number;
  preselectedLotIds: readonly number[];
  onClose: () => void;
  onSaved: (seqNo: number, edited: boolean) => void;
}

const useStoredResult = (resultId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['oqc-shipment', 'result', resultId ?? 0] as const,
    enabled: resultId !== null,
    staleTime: 0,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-results/{inspectionResultId}', {
          params: { path: { inspectionResultId: resultId ?? 0 } },
          signal,
        }),
      ),
  });
};

export const ShipmentResultDrawer = (props: ShipmentResultDrawerProps) => {
  const { inspectionRequestId, editing, seqNo, onClose, onSaved, planVersionId } = props;
  const resultId = editing?.inspectionResultId ?? null;
  const versionId = planVersionId ?? null;
  const version = usePlanVersion(versionId);
  const specs = useInspectionItemSpecs(versionId);
  const plan = useInspectionPlan(version.data?.inspectionPlanId ?? null);
  const drawings = useDrawings(versionId);
  const measured = useMeasurements(versionId === null ? null : resultId);
  const storedResult = useStoredResult(resultId);
  const save = useSaveShipmentResult(inspectionRequestId, () => onSaved(seqNo, editing !== null));

  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const requestClose = () => {
    if (save.isSaving) return;
    if (dirty) setAsking(true);
    else onClose();
  };

  const title = editing === null ? d.addTitle(seqNo) : d.editTitle(seqNo);
  const loading =
    (versionId !== null &&
      (version.isPending || specs.isPending || (resultId !== null && measured.isPending))) ||
    (resultId !== null && storedResult.isPending);
  const failed =
    (versionId !== null && (version.isError || specs.isError || measured.isError)) ||
    storedResult.isError;

  return (
    <>
      <Dialog
        open
        size="lg"
        className="iqc-result-dialog oqc-shipment-drawer"
        closeOnBackdropClick={false}
        showCloseButton={false}
        aria-label={title}
        onClose={requestClose}
      >
        <DialogWidthGrip label={t.dialog.widthGrip} storageKey="omf-mes:oqc-result-dialog:width" />
        {loading ? (
          <p className="field-note">{d.loading}</p>
        ) : failed ? (
          <AlertBanner variant="error">{t.dialog.loadFailed}</AlertBanner>
        ) : (
          <ShipmentResultForm
            {...props}
            version={version.data ?? null}
            specs={[...(specs.data ?? [])].sort((a, b) => a.sequenceNo - b.sequenceNo)}
            planLabel={plan.data?.inspectionPlanCode ?? '-'}
            drawings={drawings.data ?? []}
            measured={resultId === null ? [] : (measured.data ?? [])}
            storedDefects={storedResult.data?.defects ?? []}
            storedRemarks={storedResult.data?.remarks ?? ''}
            save={save}
            onDirtyChange={setDirty}
            onCancel={requestClose}
          />
        )}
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

interface FormProps extends ShipmentResultDrawerProps {
  version: PlanVersion | null;
  specs: ItemSpec[];
  planLabel: string;
  drawings: { attachmentId: number; blob: Blob }[];
  measured: readonly Measured[];
  storedDefects: readonly { defectCodeId: number; defectQty: number; defectDescription?: string }[];
  storedRemarks: string;
  save: ReturnType<typeof useSaveShipmentResult>;
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
}

const ShipmentResultForm = ({
  inspectionRequestId,
  itemId,
  itemParts,
  uomId,
  uomCode,
  views,
  results,
  editing,
  seqNo,
  preselectedLotIds,
  version,
  specs,
  planLabel,
  drawings,
  measured,
  storedDefects,
  storedRemarks,
  save,
  onDirtyChange,
  onCancel,
}: FormProps) => {
  const uoms = useUomLookup();
  const { session } = useSession();
  const inspector = session?.worker ?? null;
  const resultId = editing?.inspectionResultId ?? null;
  const noPlan = version === null;
  const versionAcceptance = version?.acceptanceNumber ?? null;
  const dimensions = specs.filter((spec) => kindOf(spec) === 'dimension');
  const checkItems = specs.filter((spec) => kindOf(spec) === 'check');
  const xrfParts = specs.filter((spec) => kindOf(spec) === 'xrf').map(xrfPartOf);
  const xrfReports = useXrfReports(resultId);
  const maxN = Math.max(0, ...dimensions.map((item) => item.measurementCount));

  const lots: InspectionLotForward[] = views.map((view) => view.lot);
  const activeIds = lots.map((lot) => lot.lotId);
  const [initialMatch] = useState(() =>
    (editing?.matchedLotIds ?? preselectedLotIds).filter((id) => activeIds.includes(id)),
  );
  const initialReason = editing?.reinspectionReasonCode ?? null;
  const [reason, setReason] = useState<string | null>(initialReason);
  const [stored] = useState(() => splitJudgmentReason(storedRemarks));
  const [changeReason, setChangeReason] = useState(stored.reason);
  const [serialRows, setSerialRows] = useState<SerialRow[]>([]);
  const [initialDefects] = useState(() => toDefectRows(storedDefects));
  const [defectRows, setDefectRows] = useState<DefectRowDraft[]>(initialDefects);
  const [planOpen, setPlanOpen] = useState(false);
  const inspectedAtId = useId();
  const inspectedQtyId = useId();
  const targetId = useId();
  const verdictId = useId();
  const infoId = useId();

  const qtyOf = (lotIds: readonly number[]): number =>
    lots.filter((lot) => lotIds.includes(lot.lotId)).reduce((sum, lot) => sum + lot.lotQty, 0);

  const judgmentInputOf = (f: PartsIqcForm, qty: number): JudgmentInput =>
    sharedJudgmentInputOf(f, { dimensions, checkItems }, versionAcceptance, {
      inspectedQty: qty > 0 ? qty : null,
      checkDefects: checkItems.map(() => null),
      aqlAcceptance: null,
    });

  const suggestedOf = (f: PartsIqcForm, qty: number): ReturnType<typeof suggestedJudgmentOf> =>
    withXrfJudgment(
      suggestedJudgmentOf(judgmentInputOf(f, qty)),
      xrfJudgmentOf(xrfSummaryOf(xrfParts, f.xrf)),
      qty > 0 ? qty : null,
    );

  const [initial] = useState((): PartsIqcForm => {
    const saved = toPlantDateTimeParts(editing?.inspectedAt ?? null);
    return restoreMeasured(
      emptyForm(saved === null ? plantNowLocal() : `${saved.date}T${saved.time}`),
      specs,
      measured,
      { aqlDefects: false, keepRejected: true },
    );
  });
  const [history, dispatch] = useReducer(
    historyReducer<FormSnapshot>,
    { form: initial, lots: initialMatch },
    startHistory,
  );
  const form = history.present.form;
  const matched = history.present.lots;
  const change = (next: PartsIqcForm) => {
    if (next === form) return;
    dispatch({ type: 'change', next: { form: next, lots: matched } });
  };
  const setMatched = (lotIds: number[]) =>
    dispatch({ type: 'change', next: { form, lots: lotIds } });
  const inspectedQty = qtyOf(matched);

  const [initialChosen] = useState<string | null>(() => {
    const stored = editing?.overallJudgmentCode ?? '';
    if (stored === '') return null;
    return noPlan || stored !== suggestedOf(initial, qtyOf(initialMatch)) ? stored : null;
  });
  const [chosen, setChosen] = useState<string | null>(initialChosen);

  const input = judgmentInputOf(form, inspectedQty);
  const suggested = noPlan ? null : suggestedOf(form, inspectedQty);
  const xrfSummary = xrfSummaryOf(xrfParts, form.xrf);
  const xrfInvalid = hasInvalidXrf(form.xrf);
  const staged = useStagedAttachments(inspectionRequestId, lots);
  const itemsPending = !noPlan && suggested === null;
  const overall = chosen === '' ? null : (chosen ?? suggested);
  const rejected = overall === 'REJECTED';
  // 시료를 다 재지 않아 자동 판정이 비어도, 이미 허용 수를 넘었으면 불합격 항목이다.
  const hasRejectedItem =
    suggested === 'REJECTED' ||
    input.dimensions.some((each, index) => {
      const item = dimensions[index];
      return item !== undefined && each.outCount > acceptanceOf(item, versionAcceptance);
    });
  const needsChangeReason = overall === 'ACCEPTED' && hasRejectedItem;
  const defectChoices = useDefectChoices(version?.inspectionPlanVersionId ?? null, rejected);

  const [inspectedDate = '', inspectedTimeRaw = ''] = form.inspectedAt.split('T');
  const inspectedTime = inspectedTimeRaw.slice(0, 5);
  const changeInspectedAt = (date: string, time: string) =>
    change({ ...form, inspectedAt: date === '' ? '' : `${date}T${time === '' ? '00:00' : time}` });

  const manualUnjudged = dimensions.filter(
    (item) =>
      isManualDimension(item) &&
      (form.checks[item.inspectionItemSpecId] ?? null) === null &&
      (form.values[item.inspectionItemSpecId] ?? []).some((text) => numberOf(text) !== null),
  );

  const overridden = overriddenLotsOf({
    results,
    editingResultId: resultId,
    seqNo,
    matchedLotIds: matched,
    judgmentCode: overall,
  });
  const needsReason = overridden.length > 0;
  const ruleCode = ruleCodeOf(save.error);
  const matchError = ruleCode === 'MATCHED_LOT_REQUIRED' ? d.ruleErrors.MATCHED_LOT_REQUIRED : null;
  const reasonError =
    ruleCode === 'REINSPECTION_REASON_REQUIRED' ? d.ruleErrors.REINSPECTION_REASON_REQUIRED : null;
  const lotNoOf = (lotId: number): string =>
    lots.find((lot) => lot.lotId === lotId)?.lotNo ?? String(lotId);

  const matchDirty =
    matched.length !== initialMatch.length || matched.some((id) => !initialMatch.includes(id));
  const dirty =
    !sameForm(form, initial) ||
    matchDirty ||
    reason !== initialReason ||
    chosen !== initialChosen ||
    changeReason !== stored.reason ||
    !sameDefectRows(defectRows, initialDefects) ||
    serialRows.length > 0 ||
    staged.files.length > 0;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const measurementsOf = (measuredAt: string): MeasurementInput[] => [
    ...sharedMeasurementsOf(form, { dimensions, checkItems }, measuredAt),
    ...xrfMeasurementsOf(xrfParts, form.xrf, measuredAt),
  ];

  const blocked =
    save.isSaving ||
    staged.uploading ||
    matched.length === 0 ||
    inspectedQty <= 0 ||
    form.inspectedAt === '' ||
    overall === null ||
    manualUnjudged.length > 0 ||
    xrfInvalid ||
    (rejected && hasIncompleteDefectRow(defectRows)) ||
    (needsReason && reason === null) ||
    (needsChangeReason && changeReason.trim() === '');

  const submit = async (): Promise<void> => {
    if (blocked || overall === null) return;
    const inspectedAt = toOffset(form.inspectedAt);
    const remarks = needsChangeReason
      ? withJudgmentReason(changeReason, stored.remarks)
      : stored.remarks;
    const variables: SaveShipmentResultVariables = {
      inspectionRequestId,
      uomId,
      judgmentCode: overall,
      matchedLotIds: matched,
      reinspectionReasonCode: reason,
      inspectedAt,
      measurements: specs.length === 0 ? undefined : measurementsOf(inspectedAt),
      serials: toSerialInputs(serialRows),
      defects:
        overall === 'REJECTED' && !sameDefectRows(defectRows, initialDefects)
          ? toDefectInputs(defectRows)
          : undefined,
      ...(needsChangeReason ? { judgmentChangeReason: changeReason.trim() } : {}),
      ...(remarks === storedRemarks ? {} : { remarks }),
      editing:
        editing === null
          ? null
          : { inspectionResultId: editing.inspectionResultId, versionNo: editing.versionNo },
    };
    if (!(await staged.upload(matched))) return;
    save.write(variables);
  };

  const clearForm = () => {
    change(emptyForm(form.inspectedAt));
    setChosen(null);
    setChangeReason('');
    setDefectRows([]);
  };

  const bannerError =
    ruleCode === 'MATCHED_LOT_REQUIRED' || ruleCode === 'REINSPECTION_REASON_REQUIRED'
      ? null
      : save.error;

  const targetCells: DetailHeadCell[] = [
    { key: 'itemCode', label: s.facts.itemCode, value: itemParts?.code ?? '-', code: true },
    {
      key: 'itemName',
      label: s.facts.itemName,
      size: 'wide',
      value: <FitLine text={itemParts?.name ?? '-'} />,
    },
    itemSpecCell({ itemCode: itemParts?.code }),
    {
      key: 'plan',
      label: t.target.plan,
      valueClassName: 'detail-head-action',
      value: (
        <>
          {planLabel}
          {!noPlan && (
            <Button
              variant="outlined"
              size="sm"
              className="iqc-result-plan-link"
              onClick={() => setPlanOpen(true)}
            >
              {t.plan.open}
            </Button>
          )}
        </>
      ),
    },
    ...(dimensions.length > 0
      ? [
          {
            key: 'condition',
            label: t.target.condition,
            value:
              version?.aqlValue == null
                ? t.target.conditionNone
                : t.target.conditionAql(version.aqlValue),
          },
          {
            key: 'sample',
            label: t.target.sample,
            value: t.target.sampleValue(maxN, versionAcceptance ?? 0),
          },
        ]
      : []),
    { key: 'inspector', label: t.target.inspector, value: inspector?.workerName ?? '-' },
  ];
  const infoCells: DetailHeadCell[] = [
    {
      key: 'inspectedAt',
      label: t.lot.inspectedAt,
      size: 'wide',
      valueClassName: 'iqc-result-kv-input',
      value: (
        <>
          <DatePicker
            id={inspectedAtId}
            aria-label={t.lot.inspectedAt}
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
    {
      key: 'inspectedQty',
      label: (
        <span className="info-label">
          {t.lot.inspectedQty}
          <InfoTip text={d.inspectedQtyHint} />
        </span>
      ),
      valueClassName: 'iqc-result-kv-input',
      value: (
        <TextField
          id={inspectedQtyId}
          aria-label={t.lot.inspectedQty}
          readOnly
          value={formatQty(inspectedQty)}
          trailingIcon={<span>{uomCode}</span>}
        />
      ),
    },
  ];

  return (
    <div className="parts-iqc-form iqc-result-form is-single">
      {planOpen && version !== null && (
        <PlanDialog
          planCode={planLabel}
          itemParts={itemParts}
          version={version}
          specs={specs}
          uomCodeOf={uoms.codeOf}
          seqNo={seqNo}
          drawings={<DrawingImages drawings={drawings} />}
          onClose={() => setPlanOpen(false)}
        />
      )}

      <div className="iqc-result-input iqc-result-single">
        <section className="iqc-result-card" aria-labelledby={targetId}>
          <div className="iqc-result-sec-head">
            <h3 id={targetId} className="parts-iqc-sub-title">
              {t.target.heading}
            </h3>
            <Chip size="sm" status="info">
              {s.results.seq(seqNo)}
            </Chip>
          </div>
          <DetailHead label={t.target.heading} className="iqc-result-target" cells={targetCells} />
        </section>

        <section className="iqc-result-card" aria-labelledby={infoId}>
          <h3 id={infoId} className="parts-iqc-sub-title">
            {d.infoHeading}
          </h3>
          <DetailHead label={d.infoHeading} className="iqc-result-target" cells={infoCells} />
          <LotMatchField
            layout="table"
            lots={lots}
            uomCode={uomCode}
            value={matched}
            error={matchError}
            disabled={save.isSaving}
            onChange={setMatched}
            text={d}
            renderExtra={(lot) => {
              const view = views.find((each) => each.lot.lotId === lot.lotId);
              return view === undefined ? null : <LotJudgmentChip code={view.judgmentCode} />;
            }}
          />
          {needsReason && overall !== null ? (
            <ReinspectionReasonField
              overridden={overridden}
              lotNoOf={lotNoOf}
              judgmentCode={overall}
              value={reason}
              error={reasonError}
              disabled={save.isSaving}
              onChange={setReason}
              text={d}
              lotLabel={(lotNo) => lotNo}
            />
          ) : reasonError !== null ? (
            <p className="field-error" role="alert">
              {reasonError}
            </p>
          ) : null}
        </section>

        <section className="iqc-result-card" aria-label={t.dimension.heading}>
          {!noPlan && (
            <MeasurementTable
              headNote={specs.length > 0 ? <InfoTip text={d.planVersionNote} /> : null}
              items={dimensions}
              uomCodeOf={uoms.codeOf}
              values={form.values}
              versionAcceptance={versionAcceptance}
              judgments={form.checks}
              disabled={save.isSaving}
              onPasteValues={(edits) => change(withMeasurementEdits(form, edits))}
              onChange={(id, index, text) => change(withValue(form, id, index, text))}
              onJudge={(id, judgment) =>
                change({ ...form, checks: { ...form.checks, [id]: judgment } })
              }
              blockedNote={
                manualUnjudged.length > 0
                  ? messages.iqcInspection.measurements.blockedIncomplete
                  : null
              }
              checkItems={checkItems}
              texts={form.texts}
              onText={(item, text) =>
                change({ ...form, texts: { ...form.texts, [item.inspectionItemSpecId]: text } })
              }
            />
          )}
          {noPlan && (
            <div className="parts-iqc-no-plan">
              <PlanNote text={d.noPlan} />
            </div>
          )}
          <DrawingImages drawings={drawings} />
          <InspectionGuideNotice inspectionRequestId={inspectionRequestId} />
        </section>

        {!noPlan && xrfParts.length > 0 && (
          <section className="iqc-result-card" aria-label={t.xrf.heading}>
            <XrfSection
              parts={xrfParts}
              form={form.xrf}
              disabled={save.isSaving}
              onChange={(xrf) => change({ ...form, xrf })}
              reports={xrfReports}
            />
          </section>
        )}

        <section className="iqc-result-card" aria-labelledby={verdictId}>
          <div className="iqc-result-verdict">
            <h3 id={verdictId} className="parts-iqc-sub-title">
              {t.verdict.overall}
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </h3>
            <VerdictButtons
              label={t.verdict.overall}
              value={overall}
              disabled={save.isSaving}
              onChange={(code) => setChosen(code ?? (chosen === null ? overall : ''))}
            />
            {suggested === null ? null : (
              <span className="iqc-result-auto">
                <span className="parts-iqc-auto-label">{t.verdict.suggested}</span>
                <Chip size="sm" status={suggested === 'REJECTED' ? 'error' : 'success'}>
                  {t.judgment[suggested] ?? suggested}
                </Chip>
                <span className="parts-iqc-muted">
                  {t.verdict.defectItems(
                    defectItemCountOf(input) + xrfExceededPartCount(xrfParts, form.xrf),
                  )}
                </span>
              </span>
            )}
          </div>
          {xrfSummary.parts > 0 && (
            <p className="parts-iqc-muted">
              {t.xrf.summary(xrfSummary.exceeded, xrfSummary.missing)}
            </p>
          )}
          {itemsPending ? (
            <p
              className="iqc-inspection-action-note attach-confirm-note"
              data-tone="info"
              role="status"
            >
              <Icon name="info" size={16} aria-hidden />
              {d.itemsOptional}
            </p>
          ) : null}
          <JudgmentChange
            needsReason={needsChangeReason}
            reason={changeReason}
            onReasonChange={setChangeReason}
            disabled={save.isSaving}
            className="parts-iqc-stretch"
          />
          {rejected && (
            <DefectReasonRows
              choices={defectChoices}
              rows={defectRows}
              onChange={setDefectRows}
              disabled={save.isSaving}
              uomCode={uomCode}
            />
          )}
        </section>

        {editing === null ? (
          <div className="iqc-result-card">
            <SerialJudgments
              inspectionRequestId={inspectionRequestId}
              itemId={itemId}
              rows={serialRows}
              onChange={setSerialRows}
              disabled={save.isSaving}
            />
          </div>
        ) : null}

        <div className="iqc-result-card">
          <InboundAttachmentTable
            inspectionRequestId={inspectionRequestId}
            lots={lots}
            uomCode={uomCode}
            canLink={false}
            staged={{ files: staged.files, lotIds: matched, onRemove: staged.remove }}
            action={
              <DirectAttachButton
                onPick={staged.add}
                disabled={matched.length === 0 || save.isSaving || staged.uploading}
              />
            }
          />
        </div>

        {bannerError === null ? null : ruleCode === 'CONFIRMED_BY_SHIPMENT_COMPLETION' ? (
          <AlertBanner variant="error">{d.confirmedByShipment}</AlertBanner>
        ) : (
          <SaveErrorBanner error={bannerError} />
        )}
      </div>

      <div className="parts-iqc-footer parts-iqc-drawer-footer">
        <Button
          variant="text"
          leadingIcon={<Icon name="undo" />}
          disabled={history.past.length === 0 || save.isSaving}
          onClick={() => dispatch({ type: 'undo' })}
        >
          {t.footer.undo}
        </Button>
        <IconButton
          className="parts-iqc-redo"
          aria-label={t.footer.redo}
          icon="redo"
          disabled={history.future.length === 0 || save.isSaving}
          onClick={() => dispatch({ type: 'redo' })}
        />
        <span className="parts-iqc-footer-gap" />
        <Button variant="text" disabled={save.isSaving} onClick={clearForm}>
          {t.footer.clear}
        </Button>
        <Button variant="outlined" disabled={save.isSaving} onClick={onCancel}>
          {d.cancel}
        </Button>
        <Button
          variant="filled"
          className="parts-iqc-submit"
          loading={save.isSaving || staged.uploading}
          disabled={blocked}
          onClick={() => void submit()}
        >
          {d.save}
        </Button>
      </div>
    </div>
  );
};
