import { PlanUpdateNotice } from './plan-update-notice';
import {
  AlertBanner,
  Button,
  Chip,
  IconButton,
  Icon,
  TextArea,
  TextField,
  useToast,
} from '@crefle/web-ui';
import {
  isLotGroupInspection,
  type components,
  type FourMChangeForward,
  type InspectionAqlPlanForward,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';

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
import { FitLine } from '../../patterns/fit-line';
import { InfoTip } from '../../patterns/info-tip';
import { formatQty } from '../../patterns/package-qty';
import { InspectionGuideNotice } from '../../patterns/inspection-guide';
import { itemSpecCell } from '../../patterns/item-spec';
import { SaveErrorBanner } from '../../patterns/master';
import { FieldLabel } from '../iqc-inspection/field-label';
import {
  formatPlantDateTime,
  plantNowLocal,
  PLANT_UTC_OFFSET,
  toPlantDateTimeParts,
} from '../../patterns/plant-time';
import { useSession } from '../../patterns/session';
import { TimeField, type TimeFieldLabels } from '../../patterns/time-field';
import {
  useDefectCodes,
  useInspectionItemSpecs,
  useInspectionRequestDetail,
} from '../iqc-inspection/queries';
import type { LevelDialogValues } from '../inspection-level/level-dialog';
import { useLevelWrite } from '../inspection-level/level-write';
import {
  FourMChange,
  fourMBodyOf,
  fourMDraftOf,
  isFourMIncomplete,
  isSameFourM,
  type FourMChangeDraft,
} from '../iqc-inspection/four-m-change';
import {
  ItemLevel,
  ItemLevelStep,
  readPendingLevel,
  storePendingLevel,
} from '../iqc-inspection/item-level';
import { useItemNames, useLotNumbers } from '../iqc-inspection/reference-lookup';
import { sampleQtyOf } from '../iqc-inspection/sample-qty';
import { WorkerConnectDialog } from '../iqc-inspection/worker-connect-dialog';
import { ResultValues } from './result-values';
import { InboundDetail, type InboundDetailProps } from './inbound-detail';
import { splitRuleErrors } from './lot-judgment';
import { useInboundFourM, useInboundInspection } from './inbound-queries';
import { inspectionSourceOf, type InspectionSource } from './inspection-source';
import { DrawingImages, PlanDialog } from './plan-dialog';
import { SkippedOverview } from './skipped-overview';
import { VerdictButtons } from './verdict-buttons';
import { useUomLookup, withUom } from '../iqc-inspection/uom-lookup';
import {
  checkRowCount,
  countOf,
  emptyForm,
  historyReducer,
  numberOf,
  sameForm,
  startHistory,
  stepTarget,
  withValue,
  withMeasurementEdits,
  type FormSnapshot,
  type PartsIqcForm,
} from './form-state';
import {
  acceptanceOf,
  kindOf,
  defectItemCountOf,
  rejectedQtyOf,
  serverExpectedOf,
  suggestedJudgmentOf,
} from './judgment';
import { splitJudgmentReason, withJudgmentReason } from './judgment-reason';
import {
  judgmentInputOf as sharedJudgmentInputOf,
  measurementsOf as sharedMeasurementsOf,
  restoreMeasured,
} from './measurement-inputs';
import { isManualDimension, MeasurementTable } from './measurement-table';
import {
  useDrawings,
  useInboundInfo,
  useInspectionPlan,
  usePlanVersion,
  useSubmitInspection,
  type SubmitVariables,
} from './queries';
import {
  hasInvalidXrf,
  withXrfJudgment,
  xrfExceededPartCount,
  xrfJudgmentOf,
  xrfMeasurementsOf,
  xrfPartOf,
  xrfSummaryOf,
} from './xrf';
import { useXrfReports } from './xrf-report';
import { XrfSection } from './xrf-section';

type ItemSpec = components['schemas']['InspectionItemSpec'];
type DefectCode = {
  defectCodeId: number;
  defectCode: string;
  defectName: string;
  parentDefectCodeId?: number | null;
  isActive?: boolean;
};

const t = messages.partsIqcInspection;
const tResult = messages.iqcInspection.result;
const tFacts = messages.iqcInboundLot.detail.facts;

export const TIME_LABELS: TimeFieldLabels = {
  field: t.lot.inspectedTime,
  hourList: t.lot.inspectedHour,
  minuteList: t.lot.inspectedMinute,
  hourHead: t.lot.hourHead,
  minuteHead: t.lot.minuteHead,
  placeholder: t.lot.timePlaceholder,
};

const toOffset = (local: string): string => `${local}:00${PLANT_UTC_OFFSET}`;
const REMARKS_MAX = 200;

export type InspectionFormDraft = NonNullable<FormProps['draft']>;

export interface InspectionDetailProps {
  inspectionRequestId: number;
  oa?: boolean;
  scanOpen?: InboundDetailProps['scanOpen'];
  onResultClosed?: () => void;
}

export const InspectionDetail = ({
  inspectionRequestId,
  oa = false,
  scanOpen = null,
  onResultClosed,
}: InspectionDetailProps) => {
  const { session } = useSession();
  const detail = useInspectionRequestDetail(inspectionRequestId);
  const versionId = detail.data?.inspectionPlanVersionId ?? null;
  const version = usePlanVersion(versionId);
  const specs = useInspectionItemSpecs(versionId);
  const plan = useInspectionPlan(version.data?.inspectionPlanId ?? null);
  const drawings = useDrawings(versionId);
  const [skippedPlanOpen, setSkippedPlanOpen] = useState(false);
  const [inboundPlanOpen, setInboundPlanOpen] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  useEffect(() => setFormDirty(false), [inspectionRequestId]);
  const inbound = useInboundInfo(inspectionRequestId);
  const defectCodes = useDefectCodes(true);
  const items = useItemNames([detail.data?.itemId]);
  const lots = useLotNumbers([detail.data?.lotId]);
  const uoms = useUomLookup();
  const inboundFlow = detail.data !== undefined && isLotGroupInspection(detail.data);
  const inboundInspection = useInboundInspection(inboundFlow ? inspectionRequestId : null);
  const firstInboundLotNo = inboundFlow ? (inboundInspection.data?.lots?.[0]?.lotNo ?? null) : null;
  const inboundFourM = useInboundFourM(
    oa ? firstInboundLotNo : null,
    oa && firstInboundLotNo !== null ? (detail.data?.itemId ?? null) : null,
  );

  const [pendingLevel, setPendingLevel] = useState<LevelDialogValues | null>(null);
  useEffect(() => {
    setPendingLevel(oa ? readPendingLevel(inspectionRequestId) : null);
  }, [oa, inspectionRequestId]);
  const levelWrite = useLevelWrite(() => undefined);
  const savePendingLevel = () => {
    if (pendingLevel !== null) {
      levelWrite.write(pendingLevel);
      storePendingLevel(inspectionRequestId, null);
      setPendingLevel(null);
    }
  };

  const loading =
    detail.isPending || (versionId !== null && (version.isPending || specs.isPending));
  const failed = detail.isError || version.isError || specs.isError;
  const sortedSpecs = () => [...(specs.data ?? [])].sort((a, b) => a.sequenceNo - b.sequenceNo);

  const oaOf = (request: NonNullable<typeof detail.data>): FormProps['oa'] =>
    oa
      ? {
          hasLot: request.lotId !== null || firstInboundLotNo !== null,
          fourMStored: inboundFlow ? (inboundFourM.data ?? null) : request.fourMChange,
          itemId: request.itemId,
          levelItem: (() => {
            const parts = items.partsOf(request.itemId);
            return parts === null ? null : { itemCode: parts.code, itemName: parts.name };
          })(),
          pendingLevel,
          onPickLevel: (values: LevelDialogValues) => {
            setPendingLevel(values);
            storePendingLevel(inspectionRequestId, values);
          },
        }
      : null;

  const renderInboundForm: InboundDetailProps['renderForm'] = ({
    drawer,
    draft,
    formKey,
    onDirtyChange: formDirtyChange,
  }) => {
    if (detail.data === undefined) return null;
    if (versionId !== null && (version.data === undefined || specs.data === undefined)) {
      return <AlertBanner variant="error">{t.dialog.loadFailed}</AlertBanner>;
    }
    if (inboundFourM.isError)
      return <AlertBanner variant="error">{t.dialog.loadFailed}</AlertBanner>;
    if (inboundFourM.fetchStatus === 'fetching' && inboundFourM.data === undefined) {
      return <p className="field-note">{t.dialog.loading}</p>;
    }
    return (
      <InspectionForm
        key={`${formKey}/${String(versionId)}`}
        request={detail.data}
        version={version.data ?? null}
        specs={sortedSpecs()}
        planLabel={plan.data === undefined ? '-' : plan.data.inspectionPlanCode}
        itemParts={items.partsOf(detail.data.itemId)}
        source={inspectionSourceOf(inboundInspection.data ?? detail.data)}
        qtyLabel={withUom(formatQty(detail.data.targetQty), uoms.codeOf(detail.data.uomId))}
        inbound={
          inboundInspection.data === undefined
            ? inbound.data
            : {
                supplierLabel: inboundInspection.data.supplierName ?? null,
                receivedAt: inboundInspection.data.receivedAt ?? null,
              }
        }
        drawings={drawings.data ?? []}
        inspector={session?.worker ?? null}
        appUserId={session?.userId ?? null}
        draft={draft}
        onDirtyChange={(dirty) => {
          setFormDirty(dirty);
          formDirtyChange(dirty);
        }}
        drawer={drawer}
        oa={oaOf(detail.data)}
      />
    );
  };

  if (inboundFlow && detail.data !== undefined && detail.data.statusCode !== 'SKIPPED') {
    const aql = version.data?.aqlValue;
    const planText = plan.data?.inspectionPlanCode ?? '';
    const planNote = aql == null ? null : t.target.conditionAql(aql);

    const latestSeqNo = (inboundInspection.data?.results ?? []).reduce<number | null>(
      (max, result) => (max === null || result.seqNo > max ? result.seqNo : max),
      null,
    );
    return (
      <>
        <PlanUpdateNotice
          requestId={inspectionRequestId}
          dirty={formDirty}
          enabled={['REQUESTED', 'IN_PROGRESS'].includes(detail.data.statusCode)}
        />
        <InboundDetail
          inspectionRequestId={inspectionRequestId}
          itemParts={items.partsOf(detail.data.itemId)}
          planText={planText === '' ? '-' : planText}
          planNote={planNote}
          planAction={
            version.data === undefined || specs.data === undefined ? null : (
              <Button variant="outlined" size="sm" onClick={() => setInboundPlanOpen(true)}>
                {t.plan.open}
              </Button>
            )
          }
          uomCode={uoms.codeOf(detail.data.uomId) ?? ''}
          renderForm={renderInboundForm}
          scanOpen={scanOpen}
          onResultClosed={onResultClosed}
          onConfirmed={savePendingLevel}
          renderValues={(result) => (
            <ResultValues
              inspectionResultId={result.inspectionResultId}
              seqNo={result.seqNo}
              uomId={detail.data.uomId}
              specs={specs.data ?? []}
              defectCodes={(defectCodes.data ?? []) as DefectCode[]}
              inputOrder
            />
          )}
        />
        {inboundPlanOpen && version.data !== undefined && specs.data !== undefined && (
          <PlanDialog
            planCode={plan.data === undefined ? '-' : plan.data.inspectionPlanCode}
            itemParts={items.partsOf(detail.data.itemId)}
            version={version.data}
            specs={sortedSpecs()}
            uomCodeOf={uoms.codeOf}
            seqNo={latestSeqNo}
            drawings={<DrawingImages drawings={drawings.data ?? []} />}
            onClose={() => setInboundPlanOpen(false)}
          />
        )}
      </>
    );
  }

  const body = () => {
    if (loading) return <p className="field-note">{t.dialog.loading}</p>;
    if (failed || detail.data === undefined)
      return <AlertBanner variant="error">{t.dialog.loadFailed}</AlertBanner>;
    if (detail.data.statusCode !== 'SKIPPED')
      return <AlertBanner variant="info">{t.dialog.legacyUnsupported}</AlertBanner>;
    return (
      <>
        <SkippedOverview
          itemLabels={{ code: t.target.itemCode, name: t.target.itemName }}
          itemParts={items.partsOf(detail.data.itemId)}
          planCode={plan.data?.inspectionPlanCode ?? '-'}
          requestNo={detail.data.inspectionRequestNo}
          lotNo={
            inboundFlow
              ? (inboundInspection.data?.lots ?? []).map((lot) => lot.lotNo).join(', ') || '-'
              : lots.labelOf(detail.data.lotId)
          }
          lotFacts={[
            { key: 'supplier', label: t.lot.supplier, value: inbound.data?.supplierLabel ?? '-' },
            {
              key: 'qty',
              label: t.lot.qty,
              value: withUom(String(detail.data.targetQty), uoms.codeOf(detail.data.uomId)),
            },
            {
              key: 'receivedAt',
              label: t.lot.receivedAt,
              value: formatPlantDateTime(inbound.data?.receivedAt ?? null) ?? '-',
            },
          ]}
          planAction={
            version.data === undefined || specs.data === undefined ? null : (
              <Button variant="outlined" size="sm" onClick={() => setSkippedPlanOpen(true)}>
                {t.plan.open}
              </Button>
            )
          }
        />
        {skippedPlanOpen && version.data !== undefined && specs.data !== undefined && (
          <PlanDialog
            planCode={plan.data === undefined ? '-' : plan.data.inspectionPlanCode}
            itemParts={items.partsOf(detail.data.itemId)}
            version={version.data}
            specs={sortedSpecs()}
            uomCodeOf={uoms.codeOf}
            drawings={<DrawingImages drawings={drawings.data ?? []} />}
            onClose={() => setSkippedPlanOpen(false)}
          />
        )}
      </>
    );
  };

  return <div className="parts-iqc-detail-body">{body()}</div>;
};

export interface InspectionFormDrawer {
  seqNo: number;
  matchedLotIds: number[];
  /** [제출]·[판정 확정]이 보낼 LOT — 매칭이 비면 첨부 파일이 연결된 LOT(#493). */
  appliedLotIds?: number[];
  matchField: (onMatchChange: (lotIds: number[]) => void) => ReactNode;
  setMatchedLotIds: (lotIds: number[]) => void;
  onJudgmentChange: (judgmentCode: string | null) => void;
  /** `draft` 면 매칭 없음은 막지 않는다(임시 저장 · #493). */
  validate: (draft?: boolean) => boolean;
  ready: boolean;
  reinspectionReasonCode: string | null;
  onCancel: () => void;
  onSaved: () => void;
  onDraftSaved: (inspectionResultId: number) => void;
  attachments?: ReactNode;
  fileOnMatched?: boolean;
  uploadStaged?: () => Promise<boolean>;
  uploading?: boolean;
  onSavedAndConfirm?: () => void;
}

interface FormProps {
  request: {
    inspectionRequestId: number;
    itemId: number;
    lotId: number | null;
    targetQty: number;
    uomId: number;
    aqlPlan: InspectionAqlPlanForward | null;
  };
  version: components['schemas']['InspectionPlanVersion'] | null;
  specs: ItemSpec[];
  planLabel: string;
  itemParts: { code: string; name: string } | null;
  source: InspectionSource;
  qtyLabel: string;
  inbound: { supplierLabel: string | null; receivedAt: string | null } | undefined;
  drawings: { attachmentId: number; blob: Blob }[];
  inspector: { workerName: string } | null;
  appUserId: number | null;
  draft: {
    inspectionResultId: number;
    versionNo: number;
    inspectedQty: number;
    inspectedAt: string;
    overallJudgmentCode: string;
    remarks: string;
    defects?: readonly {
      defectCodeId: number;
      defectQty: number;
      defectDescription?: string | null;
    }[];
    measured: {
      inspectionItemSpecId: number;
      sampleNo: number;
      numericValue?: number | null;
      booleanValue?: boolean | null;
      textValue?: string | null;
      judgmentCode?: string | null;
      measuredAt?: string | null;
      xrf?: components['schemas']['XrfReading'] | null;
    }[];
  } | null;
  onDirtyChange: (dirty: boolean) => void;
  drawer: InspectionFormDrawer;
  oa: {
    hasLot: boolean;
    fourMStored: FourMChangeForward | null;
    itemId: number;
    levelItem: { itemCode: string; itemName: string } | null;
    pendingLevel: LevelDialogValues | null;
    onPickLevel: (values: LevelDialogValues) => void;
  } | null;
}

export const PlanNote = ({ text }: { text: string }) => (
  <p className="iqc-inspection-action-note parts-iqc-plan-note" data-tone="info" role="status">
    <Icon name="info" size={16} aria-hidden />
    {text}
  </p>
);

const InspectionForm = (props: FormProps) => {
  const uoms = useUomLookup();
  const { request, version, specs, draft } = props;
  const noPlan = version === null;
  const versionAcceptance = version?.acceptanceNumber ?? null;
  const { aqlPlan } = request;
  const judgmentAcceptance = aqlPlan?.acceptanceNumber ?? versionAcceptance;
  const dimensions = specs.filter((s) => kindOf(s) === 'dimension');
  const checkItems = specs.filter((s) => kindOf(s) === 'check');
  const xrfParts = specs.filter((s) => kindOf(s) === 'xrf').map(xrfPartOf);
  const xrfReports = useXrfReports(draft?.inspectionResultId ?? null);
  const planSampleQty = sampleQtyOf(
    request.targetQty,
    version === null
      ? null
      : {
          samplingMethodCode: version.samplingMethodCode,
          samplingRatio: version.samplingRatio ?? null,
          samplingQty: version.samplingQty ?? null,
        },
  );
  const defaultQty = String(aqlPlan?.sampleSize ?? planSampleQty);

  const initial = useMemo((): PartsIqcForm => {
    const saved = draft === null ? null : toPlantDateTimeParts(draft.inspectedAt);
    const form = emptyForm(saved === null ? plantNowLocal() : `${saved.date}T${saved.time}`);
    form.visualInspectedQty = draft === null ? defaultQty : String(draft.inspectedQty);
    form.remarks = splitJudgmentReason(draft?.remarks).remarks;
    return restoreMeasured(form, specs, draft?.measured ?? [], {
      aqlDefects: aqlPlan !== null,
      keepRejected: false,
    });
  }, [draft, specs, defaultQty, aqlPlan]);

  const [history, dispatch] = useReducer(
    historyReducer<FormSnapshot>,
    { form: initial, lots: props.drawer.matchedLotIds },
    startHistory,
  );
  const form = history.present.form;
  const change = (next: PartsIqcForm) => {
    if (next === form) return;
    dispatch({ type: 'change', next: { form: next, lots: history.present.lots } });
  };
  const changeMatch = (lotIds: number[]) => {
    dispatch({ type: 'change', next: { form, lots: lotIds } });
    props.drawer.setMatchedLotIds(lotIds);
  };
  const step = (type: 'undo' | 'redo') => {
    const target = stepTarget(history, type);
    if (target === undefined) return;
    dispatch({ type });
    if (target.lots !== history.present.lots) props.drawer.setMatchedLotIds([...target.lots]);
  };
  const [baseline, setBaseline] = useState(initial);
  const storedFourM = fourMDraftOf(props.oa?.fourMStored ?? null);
  const [fourM, setFourM] = useState<FourMChangeDraft>(storedFourM);
  const fourMChanged = props.oa?.hasLot === true && !isSameFourM(fourM, storedFourM);
  const fourMBlocked = fourMChanged && isFourMIncomplete(fourM);
  const [defectBaseline, setDefectBaseline] = useState<DefectRowDraft[]>(() =>
    toDefectRows(draft?.defects),
  );
  const [defectRows, setDefectRows] = useState<DefectRowDraft[]>(defectBaseline);
  const latestDefectRows = useRef(defectRows);
  latestDefectRows.current = defectRows;
  const defectsChanged = !sameDefectRows(defectRows, defectBaseline);
  // 결과 창의 검사 수준 지정은 [임시 저장]·[제출]·[판정 확정]으로 저장할 때만 남는다 — [취소]면 버린다(#493).
  const [levelDraft, setLevelDraft] = useState(props.oa?.pendingLevel ?? null);
  // 고르고 아직 저장하지 않은 검사 수준도 「저장하지 않고 나가기」를 묻는다(#493).
  const levelChanged = levelDraft !== (props.oa?.pendingLevel ?? null);
  const dirty = !sameForm(form, baseline) || fourMChanged || defectsChanged || levelChanged;
  const changeText = (item: ItemSpec, text: string) =>
    change({ ...form, texts: { ...form.texts, [item.inspectionItemSpecId]: text } });
  const defectsOf = (f: PartsIqcForm, item: ItemSpec): number | null => {
    const n = countOf(f.defects[item.inspectionItemSpecId] ?? '');
    const qty = countOf(f.visualInspectedQty);
    return n === null || n < 1 || (qty !== null && n > qty) ? null : n;
  };
  const inspectedAtId = useId();
  const [inspectedDate = '', inspectedTimeRaw = ''] = form.inspectedAt.split('T');
  const inspectedTime = inspectedTimeRaw.slice(0, 5);
  const changeInspectedAt = (date: string, time: string) =>
    change({ ...form, inspectedAt: date === '' ? '' : `${date}T${time === '' ? '00:00' : time}` });
  const judgmentInputOf = (f: PartsIqcForm) =>
    sharedJudgmentInputOf(f, { dimensions, checkItems }, versionAcceptance, {
      inspectedQty: countOf(f.visualInspectedQty),
      checkDefects: checkItems.map((item) => defectsOf(f, item)),
      aqlAcceptance: aqlPlan?.acceptanceNumber ?? null,
    });
  const [chosen, setChosen] = useState<string | null>(() => {
    const stored = draft?.overallJudgmentCode ?? '';
    return stored !== '' && (noPlan || stored !== suggestedJudgmentOf(judgmentInputOf(initial)))
      ? stored
      : null;
  });
  const [reason, setReason] = useState(() => splitJudgmentReason(draft?.remarks).reason);
  const [connectOpen, setConnectOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const latestForm = useRef(form);
  latestForm.current = form;
  const [savingDraft, setSavingDraft] = useState(false);
  const confirmAfterSave = useRef(false);
  const [savingToConfirm, setSavingToConfirm] = useState(false);
  const draftInDrawer = useRef(false);
  const toast = useToast();
  const notifyDraftSaved = (): void => {
    toast.show({ variant: 'success', description: tResult.draftSaved });
  };
  const submit = useSubmitInspection((result) => {
    if (levelDraft !== null && levelDraft !== props.oa?.pendingLevel)
      props.oa?.onPickLevel(levelDraft);
    if (draftInDrawer.current) {
      draftInDrawer.current = false;
      setBaseline(latestForm.current);
      setDefectBaseline(latestDefectRows.current);
      props.drawer.onDraftSaved(result.inspectionResultId);
      notifyDraftSaved();
      return;
    }
    if (confirmAfterSave.current && props.drawer.onSavedAndConfirm !== undefined) {
      props.drawer.onSavedAndConfirm();
    } else {
      props.drawer.onSaved();
    }
  }, xrfReports.resolveAttachments);

  const input = judgmentInputOf(form);
  const { inspectedQty, dimensions: dimensionResults } = input;
  const xrfSummary = xrfSummaryOf(xrfParts, form.xrf);
  const xrfJudgment = xrfJudgmentOf(xrfSummary);
  const suggested = noPlan
    ? null
    : withXrfJudgment(suggestedJudgmentOf(input), xrfJudgment, inspectedQty);
  const rejectedQty = rejectedQtyOf(input);
  const manualUnjudged = dimensions.filter(
    (item) =>
      isManualDimension(item) &&
      (form.checks[item.inspectionItemSpecId] ?? null) === null &&
      (form.values[item.inspectionItemSpecId] ?? []).some((text) => numberOf(text) !== null),
  );
  const dimensionRejectedForServer = dimensions.some((item, index) => {
    const rejectedRows = isManualDimension(item)
      ? form.checks[item.inspectionItemSpecId] === 'REJECTED'
        ? (form.values[item.inspectionItemSpecId] ?? []).filter((text) => numberOf(text) !== null)
            .length
        : 0
      : (dimensionResults[index]?.outCount ?? 0);
    return rejectedRows > acceptanceOf(item, versionAcceptance);
  });
  const fileUnlock = props.drawer.fileOnMatched === true;
  // 이미 종합 판정을 저장한 결과는 첨부가 없어도 판정을 바꿀 수 있다(#493 · 사용자 지시 2026-12-14).
  const itemsPending = !noPlan && suggested === null;
  // 종합 판정은 검사 항목을 다 채우지 않아도 고른다 — [제출]·[판정 확정]만 파일 조건으로 막는다(#493 · 2026-12-14).
  const overall = chosen === '' ? null : (chosen ?? suggested);
  const rejected = overall === 'REJECTED';
  const defectChoices = useDefectChoices(version?.inspectionPlanVersionId ?? null, rejected);
  const defectsIncomplete = rejected && hasIncompleteDefectRow(defectRows);
  const heldQtyOf = (judgment: string | null): number =>
    judgment === 'HELD' && inspectedQty !== null ? Math.max(0, inspectedQty - rejectedQty) : 0;
  const expected = serverExpectedOf(
    rejectedQty,
    judgmentAcceptance,
    heldQtyOf(overall),
    (aqlPlan !== null && dimensionRejectedForServer) || xrfJudgment === 'REJECTED',
  );
  const defectsMissing =
    aqlPlan !== null &&
    checkItems.some(
      (item) =>
        form.checks[item.inspectionItemSpecId] === 'REJECTED' && defectsOf(form, item) === null,
    );
  const needsReason = overall !== null && expected !== null && overall !== expected;
  const sampleN =
    aqlPlan === null ? planSampleQty : Math.max(0, ...dimensions.map((d) => d.measurementCount));

  const measurementsOf = (): SubmitVariables['measurements'] => [
    ...sharedMeasurementsOf(
      form,
      { dimensions, checkItems },
      toOffset(form.inspectedAt),
      (item, judgment) => checkRowCount(judgment, defectsOf(form, item), aqlPlan !== null),
    ),
    ...xrfMeasurementsOf(xrfParts, form.xrf, toOffset(form.inspectedAt)),
  ];
  const xrfInvalid = hasInvalidXrf(form.xrf);

  const variablesOf = (judgment: string, qty: number): SubmitVariables => ({
    inspectionRequestId: request.inspectionRequestId,
    draftResultId: draft?.inspectionResultId ?? null,
    draftVersionNo: draft?.versionNo ?? null,
    previousResultId: null,
    uomId: request.uomId,
    inspectedAt: toOffset(form.inspectedAt),
    inspectedQty: qty,
    rejectedQty: judgment === 'ACCEPTED' ? Math.min(rejectedQty, qty) : rejectedQty,
    overallJudgmentCode: judgment,
    measurements: measurementsOf(),
    defects: judgment === 'REJECTED' ? toDefectInputs(defectRows) : [],
    ...(needsReason ? { judgmentChangeReason: reason.trim() } : {}),
    // 저장(draftOnly)은 사유 칸을 받지 않아 비고 맨 앞 줄에 싣는다.
    remarks: needsReason ? withJudgmentReason(reason, form.remarks) : form.remarks,
    ...(fourMChanged ? { fourMChange: fourMBodyOf(fourM) } : {}),
  });
  const draftBlockOf = (): string | null => {
    if (props.inspector === null) return t.dialog.workerMissing;
    if (form.inspectedAt === '') return tResult.draftBlocked.inspectedAt;
    if (inspectedQty === null || inspectedQty <= 0) return tResult.draftBlocked.inspectedQty;
    if (fourMBlocked) return tResult.fourMChange.blocked;
    if (manualUnjudged.length > 0) return messages.iqcInspection.measurements.blockedIncomplete;
    if (xrfInvalid) return t.xrf.invalid;
    if (defectsMissing) return t.visual.defectsRequired;
    // 매칭 없는 임시 저장은 받는다(#493) — 매칭이 있는데 재검 사유가 빠진 것만 막는다.
    if (!props.drawer.ready && props.drawer.matchedLotIds.length > 0)
      return messages.iqcInboundLot.drawer.reasonRequired;
    return null;
  };
  const draftAllowed = (): boolean => {
    const blockedBy = draftBlockOf();
    if (blockedBy === null) return true;
    props.drawer.validate(true);
    toast.show({ variant: 'warning', description: blockedBy });
    return false;
  };
  const drawerBlocked =
    submit.isSaving ||
    props.inspector === null ||
    inspectedQty === null ||
    inspectedQty <= 0 ||
    form.inspectedAt === '' ||
    overall === null ||
    fourMBlocked ||
    manualUnjudged.length > 0 ||
    xrfInvalid ||
    defectsMissing ||
    defectsIncomplete ||
    (needsReason && reason.trim() === '') ||
    !props.drawer.ready ||
    props.drawer.uploading === true ||
    (itemsPending && !fileUnlock);
  /** 결과 창에서 고른 파일을 먼저 올리고, 다 올라가야 결과를 저장한다(#493). [제출]은 올리지 않는다 — 임시 저장·판정 확정만. */
  const writeAfterUpload = async (variables: SubmitVariables, upload = true): Promise<void> => {
    const uploadStaged = props.drawer.uploadStaged;
    if (upload && uploadStaged !== undefined && !(await uploadStaged())) return;
    submit.write(variables);
  };
  const onSaveResult = (thenConfirm = false) => {
    if (drawerBlocked || inspectedQty === null || overall === null) return;
    if (thenConfirm && xrfSummary.missing > 0) return;
    if (!props.drawer.validate()) return;
    draftInDrawer.current = false;
    confirmAfterSave.current = thenConfirm;
    setSavingDraft(false);
    setSavingToConfirm(thenConfirm);
    const reasonCode = props.drawer.reinspectionReasonCode;
    const variables: SubmitVariables = {
      ...variablesOf(overall, inspectedQty),
      draftOnly: true,
      matchedLotIds: props.drawer.appliedLotIds ?? props.drawer.matchedLotIds,
      ...(reasonCode === null ? {} : { reinspectionReasonCode: reasonCode }),
    };
    void writeAfterUpload(variables, thenConfirm);
  };
  const onSaveDraftInDrawer = () => {
    if (
      submit.isSaving ||
      props.drawer.uploading === true ||
      !draftAllowed() ||
      inspectedQty === null
    )
      return;
    if (!props.drawer.validate(true)) return;
    draftInDrawer.current = true;
    confirmAfterSave.current = false;
    setSavingDraft(true);
    setSavingToConfirm(false);
    const reasonCode = props.drawer.reinspectionReasonCode;
    const variables: SubmitVariables = {
      ...variablesOf(overall ?? '', inspectedQty),
      draftOnly: true,
      matchedLotIds: props.drawer.matchedLotIds,
      ...(reasonCode === null ? {} : { reinspectionReasonCode: reasonCode }),
    };
    void writeAfterUpload(variables);
  };
  const busy = submit.isSaving || props.drawer.uploading === true;
  const ruleErrors = splitRuleErrors(submit.error);
  const onDrawerJudgment = props.drawer.onJudgmentChange;
  useEffect(() => onDrawerJudgment(overall), [overall, onDrawerJudgment]);

  const dirtyCallback = useRef(props.onDirtyChange);
  dirtyCallback.current = props.onDirtyChange;
  useEffect(() => {
    dirtyCallback.current(dirty);
  }, [dirty]);
  useEffect(() => () => dirtyCallback.current(false), []);

  const clearForm = (): void => {
    const cleared = emptyForm(form.inspectedAt);
    cleared.visualInspectedQty = defaultQty;
    change(cleared);
    setChosen(null);
    setReason('');
    setFourM(storedFourM);
    setDefectRows([]);
  };

  const workerAlert = (
    <>
      {props.inspector === null && (
        <AlertBanner variant="warning">
          <div className="parts-iqc-worker-alert">
            <span>{t.dialog.workerMissing}</span>
            {props.appUserId !== null && (
              <Button variant="outlined" size="sm" onClick={() => setConnectOpen(true)}>
                {messages.usersRoles.workerLink.connect}
              </Button>
            )}
          </div>
        </AlertBanner>
      )}
    </>
  );
  const sideDialogs = (
    <>
      {planOpen && version !== null && (
        <PlanDialog
          planCode={props.planLabel}
          itemParts={props.itemParts}
          version={version}
          specs={specs}
          uomCodeOf={uoms.codeOf}
          seqNo={props.drawer.seqNo}
          drawings={<DrawingImages drawings={props.drawings} />}
          onClose={() => setPlanOpen(false)}
        />
      )}
      {connectOpen && props.appUserId !== null && (
        <WorkerConnectDialog appUserId={props.appUserId} onClose={() => setConnectOpen(false)} />
      )}
    </>
  );
  const measurementBlock = (
    <>
      {!noPlan && (
        <MeasurementTable
          minSamples={5}
          headNote={specs.length === 0 ? null : <InfoTip text={t.dialog.planVersionNote} />}
          items={dimensions}
          uomCodeOf={uoms.codeOf}
          values={form.values}
          versionAcceptance={versionAcceptance}
          judgments={form.checks}
          disabled={submit.isSaving}
          onPasteValues={(edits) => change(withMeasurementEdits(form, edits))}
          onChange={(itemId, index, text) => change(withValue(form, itemId, index, text))}
          onJudge={(itemId, judgment) =>
            change({ ...form, checks: { ...form.checks, [itemId]: judgment } })
          }
          blockedNote={
            manualUnjudged.length > 0
              ? messages.iqcInspection.measurements.blockedIncomplete
              : defectsMissing
                ? t.visual.defectsRequired
                : null
          }
          checkItems={checkItems}
          texts={form.texts}
          onText={changeText}
          {...(aqlPlan === null
            ? {}
            : {
                defects: form.defects,
                onDefects: (itemId: number, text: string) =>
                  change({ ...form, defects: { ...form.defects, [itemId]: text } }),
              })}
        />
      )}
    </>
  );
  const noPlanBlock = (
    <>
      {noPlan && (
        <div className="parts-iqc-no-plan">
          <PlanNote text={t.dialog.noPlan} />
        </div>
      )}
    </>
  );
  const defectBlock = rejected ? (
    <DefectReasonRows
      choices={defectChoices}
      rows={defectRows}
      onChange={setDefectRows}
      disabled={submit.isSaving}
    />
  ) : null;
  const reasonField = (
    <>
      {needsReason && (
        <div className="field-cell parts-iqc-stretch">
          <span className="info-label">
            <FieldLabel htmlFor="parts-iqc-reason" label={t.verdict.reason} required />
            <InfoTip text={t.verdict.reasonHint} />
          </span>
          <TextArea
            id="parts-iqc-reason"
            aria-required="true"
            fullWidth
            value={reason}
            maxLength={500}
            rows={2}
            error={submit.fieldErrors.judgmentChangeReason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      )}
    </>
  );
  const fourMBlock = (
    <>
      {props.oa !== null && props.oa.hasLot && (
        <div className="parts-iqc-card-pair">
          <section className="parts-iqc-card" aria-labelledby="parts-iqc-four-m">
            <h3 id="parts-iqc-four-m" className="parts-iqc-sub-title">
              {messages.iqcInspection.result.fourMChange.sectionTitle}
            </h3>
            <FourMChange draft={fourM} onChange={setFourM} disabled={submit.isSaving} />
          </section>
          <ItemLevelStep
            itemId={props.oa.itemId}
            item={props.oa.levelItem}
            pending={levelDraft}
            onPick={setLevelDraft}
          />
        </div>
      )}
    </>
  );
  const remarksBlock = (
    <>
      <div className="field-cell parts-iqc-stretch">
        <h3 className="parts-iqc-sub-title">
          <label htmlFor="parts-iqc-remarks">{t.visual.remarks}</label>
        </h3>
        <TextArea
          id="parts-iqc-remarks"
          fullWidth
          placeholder={t.visual.remarksPlaceholder}
          value={form.remarks}
          rows={3}
          maxLength={REMARKS_MAX}
          showCount
          onChange={(event) => change({ ...form, remarks: event.target.value })}
        />
      </div>
    </>
  );
  const saveError = <SaveErrorBanner error={ruleErrors.rest} />;

  const seqLabel = messages.iqcInboundLot.results.seq(props.drawer.seqNo);
  const conditionText =
    aqlPlan !== null
      ? t.target.conditionAqlPlan(
          aqlPlan.aqlValue,
          messages.inspectionStandard.values.aqlLevels[aqlPlan.aqlInspectionLevelCode] ??
            aqlPlan.aqlInspectionLevelCode,
          aqlPlan.sampleSize,
          aqlPlan.acceptanceNumber,
          aqlPlan.rejectionNumber,
        )
      : version?.aqlValue == null
        ? t.target.conditionNone
        : t.target.conditionAql(version.aqlValue);
  const targetCells: DetailHeadCell[] = [
    {
      key: 'itemCode',
      label: t.target.itemCode,
      value: props.itemParts?.code ?? '-',
      code: true,
    },
    {
      key: 'itemName',
      label: t.target.itemName,
      size: 'wide',
      value: <FitLine text={props.itemParts?.name ?? '-'} />,
    },
    itemSpecCell({ itemCode: props.itemParts?.code }),
    {
      key: 'plan',
      label: t.target.plan,
      valueClassName: 'detail-head-action',
      value: (
        <>
          {props.planLabel}
          {!noPlan && (
            <Button variant="outlined" size="sm" onClick={() => setPlanOpen(true)}>
              {t.plan.open}
            </Button>
          )}
        </>
      ),
    },
    { key: 'condition', label: t.target.condition, value: conditionText },
    ...(dimensions.length > 0
      ? [
          {
            key: 'sample',
            label: aqlPlan === null ? t.target.sample : t.target.sampleDimension,
            value: t.target.sampleValue(sampleN, versionAcceptance ?? 0),
          },
        ]
      : []),
    ...(noPlan
      ? []
      : [
          {
            key: 'count',
            label: t.target.dimensionCount,
            value: String(specs.filter((s) => kindOf(s) !== 'xrf').length),
          },
        ]),
    ...(props.oa !== null
      ? [
          {
            key: 'level',
            label: messages.iqcInspection.detail.fields.inspectionLevel,
            value: (
              <ItemLevel key={props.oa.itemId} itemId={props.oa.itemId} item={props.oa.levelItem} />
            ),
          },
        ]
      : []),
    { key: 'inspector', label: t.target.inspector, value: props.inspector?.workerName ?? '-' },
  ];
  const inspectedQtyError =
    form.visualInspectedQty !== '' && (inspectedQty === null || inspectedQty <= 0)
      ? t.lot.invalidInspectedQty
      : undefined;
  const lotCells: DetailHeadCell[] = [
    { key: 'supplier', label: t.lot.supplier, value: props.inbound?.supplierLabel ?? '-' },
    { key: 'inboundLot', label: props.source.label, value: props.source.no },
    { key: 'qty', label: t.lot.qty, value: props.qtyLabel },
    props.source.transferArrival
      ? { key: 'fromPlant', label: tFacts.fromPlant, value: props.source.fromPlantName ?? '-' }
      : {
          key: 'receivedAt',
          label: t.lot.receivedAt,
          value: formatPlantDateTime(props.inbound?.receivedAt ?? null) ?? '-',
        },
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
      label: t.lot.inspectedQty,
      valueClassName: 'iqc-result-kv-input',
      value: (
        <TextField
          id="parts-iqc-inspected-qty"
          aria-label={t.lot.inspectedQty}
          aria-required="true"
          inputMode="numeric"
          value={form.visualInspectedQty}
          trailingIcon={<span>{t.visual.unit}</span>}
          error={inspectedQtyError}
          onChange={(event) => change({ ...form, visualInspectedQty: event.target.value })}
        />
      ),
    },
  ];
  return (
    <div className="parts-iqc-form iqc-result-form is-single">
      {workerAlert}
      {sideDialogs}
      <div className="iqc-result-input iqc-result-single">
        <section className="iqc-result-card" aria-labelledby="iqc-result-target">
          <div className="iqc-result-sec-head">
            <h3 id="iqc-result-target" className="parts-iqc-sub-title">
              {t.target.heading}
            </h3>
            <Chip size="sm" status="info">
              {seqLabel}
            </Chip>
          </div>
          <DetailHead label={t.target.heading} className="iqc-result-target" cells={targetCells} />
        </section>

        <section className="iqc-result-card" aria-labelledby="iqc-result-lot">
          <h3 id="iqc-result-lot" className="parts-iqc-sub-title">
            {t.lot.heading}
          </h3>
          <DetailHead label={t.lot.heading} className="iqc-result-target" cells={lotCells} />
          {props.drawer.matchField(changeMatch)}
        </section>

        <section className="iqc-result-card" aria-label={t.dimension.heading}>
          {measurementBlock}
          {noPlanBlock}
          <DrawingImages drawings={props.drawings} />
          <InspectionGuideNotice inspectionRequestId={request.inspectionRequestId} />
        </section>

        {xrfParts.length > 0 && (
          <section className="iqc-result-card" aria-label={t.xrf.heading}>
            <XrfSection
              parts={xrfParts}
              form={form.xrf}
              disabled={submit.isSaving}
              onChange={(xrf) => change({ ...form, xrf })}
              reports={xrfReports}
            />
          </section>
        )}

        <section className="iqc-result-card" aria-labelledby="parts-iqc-verdict">
          <div className="iqc-result-verdict">
            <h3 id="parts-iqc-verdict" className="parts-iqc-sub-title">
              {t.verdict.overall}
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </h3>
            <VerdictButtons
              label={t.verdict.overall}
              value={overall}
              disabled={submit.isSaving}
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
              data-tone={fileUnlock ? 'info' : 'warning'}
              role="status"
            >
              <Icon name={fileUnlock ? 'info' : 'warning'} size={16} aria-hidden />
              {fileUnlock
                ? messages.iqcInboundLot.drawer.fileUnlocked
                : messages.iqcInboundLot.drawer.fileRequired}
            </p>
          ) : null}
          {reasonField}
          {defectBlock}
        </section>

        {props.oa !== null && props.oa.hasLot && (
          <div className="iqc-result-card">{fourMBlock}</div>
        )}
        <div className="iqc-result-card">{remarksBlock}</div>
        {props.drawer.attachments == null ? null : (
          <div className="iqc-result-card">{props.drawer.attachments}</div>
        )}
        {saveError}
      </div>

      <div className="parts-iqc-footer parts-iqc-drawer-footer">
        {ruleErrors.codes.map((code) => (
          <p key={code} className="field-error" role="alert">
            {messages.iqcInboundLot.drawer.ruleErrors[code]}
          </p>
        ))}
        <Button
          variant="text"
          leadingIcon={<Icon name="undo" />}
          disabled={history.past.length === 0 || submit.isSaving}
          onClick={() => step('undo')}
        >
          {t.footer.undo}
        </Button>
        <IconButton
          className="parts-iqc-redo"
          aria-label={t.footer.redo}
          icon="redo"
          disabled={history.future.length === 0 || submit.isSaving}
          onClick={() => step('redo')}
        />
        <span className="parts-iqc-footer-gap" />
        <Button variant="text" disabled={submit.isSaving} onClick={clearForm}>
          {t.footer.clear}
        </Button>
        <Button variant="outlined" disabled={submit.isSaving} onClick={props.drawer.onCancel}>
          {messages.iqcInboundLot.drawer.cancel}
        </Button>
        <Button
          variant="outlined"
          className="iqc-result-draft"
          loading={busy && savingDraft}
          disabled={busy}
          onClick={onSaveDraftInDrawer}
        >
          {tResult.save}
        </Button>
        <Button
          variant={props.drawer.onSavedAndConfirm === undefined ? 'filled' : 'outlined'}
          className="parts-iqc-submit"
          loading={busy && !savingToConfirm && !savingDraft}
          disabled={drawerBlocked}
          onClick={() => onSaveResult(false)}
        >
          {messages.iqcInboundLot.drawer.save}
        </Button>
        {props.drawer.onSavedAndConfirm === undefined ? null : (
          <Button
            variant="filled"
            className="iqc-result-confirm"
            loading={busy && savingToConfirm}
            disabled={drawerBlocked || xrfSummary.missing > 0}
            title={xrfSummary.missing > 0 ? t.xrf.confirmMissing : undefined}
            onClick={() => onSaveResult(true)}
          >
            {messages.iqcInboundLot.confirm.open}
          </Button>
        )}
      </div>
    </div>
  );
};
