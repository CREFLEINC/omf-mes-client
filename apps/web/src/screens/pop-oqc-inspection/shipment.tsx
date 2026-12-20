import { Button, Chip, Icon } from '@crefle/web-ui';
import type { components, InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useNavigate } from 'react-router';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { formatPackage, formatQty } from '../../patterns/package-qty';
import {
  PuActionBar,
  PuBand,
  PuButton,
  PuChip,
  PuCount,
  PuField,
  PuIcon,
  PuNote,
  PuPager,
  PuSection,
  PuSeg,
  PuTiles,
  puCx,
  useClientPage,
  useFitPages,
  type PuFitRef,
  type PuBandItem,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { overriddenLotsOf } from '../parts-iqc-inspection/lot-judgment';
import { ReinspectionReasonField } from '../parts-iqc-inspection/reinspection-reason-field';
import { useOqcSerialRecords } from '../oqc-inspection/queries';
import { toSerialInputs, type SerialRow } from '../oqc-inspection/serials';
import {
  defaultMatchOf,
  OPEN_STATUSES,
  overviewOfViews,
  pickedLotViewsOf,
  ruleCodeOf,
  type PickedLotView,
} from '../oqc-inspection/shipment-oqc';
import { LotJudgmentChip, portionsText, replacedText } from '../oqc-inspection/shipment-oqc-parts';
import {
  useSaveShipmentResult,
  useShipmentOqcRequest,
  useShipmentRequestRef,
  type ShipmentRequestRef,
} from '../oqc-inspection/shipment-oqc-queries';
import { QueueLoadErrorBanner } from '../oqc-inspection/load-error-banner';
import {
  ShipmentMeasurementSection,
  useShipmentMeasurements,
  type ShipmentMeasurements,
} from '../oqc-inspection/shipment-measurements';
import { SHIPMENT_JUDGMENTS } from '../oqc-inspection/shipment-result-drawer';
import type { InspectionRequestResponse } from '../oqc-inspection/types';

type ShipmentRequestLot = components['schemas']['ShipmentRequestLot'];
import { formatDateTime } from '../oqc-inspection/types';
import { withUom } from '../oqc-inspection/uom-lookup';
import { judgeOf, judgmentFromItems } from './judgment';
import { shipmentStateChip } from './queue-list';
import { useInspectionGuide } from '../../patterns/inspection-guide';
import { usePlanVersion } from '../parts-iqc-inspection/queries';
import { describeSpec } from '../pqc-panel/web-item-table';
import { useUomLookup } from '../oqc-inspection/uom-lookup';
import { bandLabel, PopPlanDialog } from './request-summary';
import {
  focusPadInput,
  hasPadRows,
  measurementPadTarget,
  nextPadKey,
  padKeysOf,
  type PadFocusRequest,
} from './pad';
import { PopSerialDialog } from './serial-step';

const pop = messages.popOqcInspection;
const ps = messages.popOqcInspection.shipment;
const tXrf = messages.partsIqcInspection.xrf;
const s = messages.oqcInspection.shipment;
const serialText = messages.oqcInspection.serials;
type OqcSerialRecord = components['schemas']['OqcSerialRecord'];
const itemsText = messages.pqcInspectionRegister.web.items;
const measureText = messages.pqcInspection.measurements;

export const usePopShipmentForm = (inspectionRequestId: number | null, workerNo: string | null) => {
  const query = useShipmentOqcRequest(inspectionRequestId);
  const request = query.data;
  const ref = useShipmentRequestRef(request?.targetId ?? null, request?.itemId ?? 0);
  const views = request === undefined ? null : pickedLotViewsOf(request);
  const results = request?.results ?? [];

  const [matched, setMatched] = useState<number[]>([]);
  const [judgment, setJudgment] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [serialRows, setSerialRows] = useState<SerialRow[]>([]);
  const [serialOpen, setSerialOpen] = useState(false);
  const [savedSeq, setSavedSeq] = useState<number | null>(null);
  const [reinspecting, setReinspecting] = useState(false);
  const [draftGen, setDraftGen] = useState(0);
  const [padKey, setPadKey] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<PadFocusRequest | null>(null);

  const resetKey =
    request === undefined
      ? null
      : `${String(request.inspectionRequestId)}#${String(results.length)}#${String(draftGen)}`;
  /* #508 작업자가 검사 항목을 고쳤을 때만 최종 판정을 항목 결과에 맞춘다. 자동으로 넣은 판정만 비운다. */
  const itemEditedRef = useRef(false);
  const autoJudgmentRef = useRef(false);
  useEffect(() => {
    if (resetKey === null || views === null) return;
    setMatched(defaultMatchOf(views.active));
    autoJudgmentRef.current = false;
    setJudgment(null);
    setReason(null);
    setSerialRows([]);
    setPadKey(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);
  useEffect(() => {
    setSavedSeq(null);
    setReinspecting(false);
  }, [inspectionRequestId]);
  const measurements = useShipmentMeasurements({
    planVersionId: request?.inspectionPlanVersionId,
    resultId: null,
    resetKey: resetKey ?? '',
  });
  useEffect(() => {
    if (!itemEditedRef.current) return;
    itemEditedRef.current = false;
    const fromItems = judgmentFromItems(measurements.rows, measurements.drafts);
    if (fromItems !== null) {
      autoJudgmentRef.current = true;
      setJudgment(fromItems);
    } else if (autoJudgmentRef.current) {
      autoJudgmentRef.current = false;
      setJudgment(null);
    }
    // 항목 입력값(drafts)이 바뀐 때만 따진다 — rows 는 같은 렌더의 값을 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measurements.drafts]);
  const popMeasurements: ShipmentMeasurements = {
    ...measurements,
    changeValue: (rowKey, value) => {
      itemEditedRef.current = true;
      measurements.changeValue(rowKey, value);
    },
    changeJudgment: (rowKey, code) => {
      itemEditedRef.current = true;
      measurements.changeJudgment(rowKey, code);
    },
  };

  const seqNo =
    request?.nextResultSeqNo ?? results.reduce((max, result) => Math.max(max, result.seqNo), 0) + 1;
  const save = useSaveShipmentResult(
    inspectionRequestId,
    () => {
      setSavedSeq(seqNo);
      setReinspecting(false);
    },
    workerNo ?? undefined,
  );

  const overridden = overriddenLotsOf({
    results,
    editingResultId: null,
    seqNo,
    matchedLotIds: matched,
    judgmentCode: judgment,
  });
  const needsReason = overridden.length > 0;

  const blockedReason: string | null = (() => {
    if (request === undefined || views === null) return pop.bar.blocked.loading;
    if (request.statusCode === 'SKIPPED') return ps.bar.blocked.skipped;
    if (!OPEN_STATUSES.includes(request.statusCode)) return ps.bar.blocked.completed;
    if (views.active.length === 0) return ps.bar.blocked.noLots;
    if (workerNo === null) return pop.bar.blocked.worker;
    if (matched.length === 0) return ps.bar.blocked.match;
    if (judgment === null) return ps.bar.blocked.judgment;
    if (needsReason && reason === null) return ps.bar.blocked.reason;
    if (measurements.hasError) return ps.bar.blocked.measurement;
    return null;
  })();

  const writable =
    request !== undefined &&
    views !== null &&
    OPEN_STATUSES.includes(request.statusCode) &&
    views.active.length > 0;
  const judgedOpen =
    writable && views.active.every((view) => view.judgmentCode !== 'NOT_INSPECTED');
  const entryOpen = writable && (!judgedOpen || reinspecting);

  const submit = () => {
    if (blockedReason !== null || request === undefined || judgment === null) return;
    setSavedSeq(null);
    const inspectedAt = new Date().toISOString();
    save.write({
      inspectionRequestId: request.inspectionRequestId,
      uomId: request.uomId,
      judgmentCode: judgment,
      matchedLotIds: matched,
      reinspectionReasonCode: needsReason ? reason : null,
      inspectedAt,
      measurements: measurements.inputs(inspectedAt),
      serials: toSerialInputs(serialRows),
      editing: null,
    });
  };

  return {
    query,
    request,
    ref: ref.data,
    views,
    results,
    seqNo,
    matched,
    setMatched,
    judgment,
    setJudgment: (code: string | null) => {
      autoJudgmentRef.current = false;
      setJudgment(code);
    },
    reason,
    setReason,
    serialRows,
    setSerialRows,
    serialOpen,
    setSerialOpen,
    writable,
    entryOpen,
    judgedOpen,
    reinspect: () => {
      setSavedSeq(null);
      setReinspecting(true);
    },
    cancelReinspect: () => {
      setReinspecting(false);
      setDraftGen((gen) => gen + 1);
    },
    measurements: popMeasurements,
    padOpen: entryOpen && hasPadRows(popMeasurements),
    padKey,
    padTarget: entryOpen ? measurementPadTarget(popMeasurements, padKey) : null,
    pickPad: setPadKey,
    focusRequest,
    goNextPad: (from: string | null) => {
      const next = nextPadKey(padKeysOf(popMeasurements), from);
      setPadKey(next);
      if (next === null) {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        return;
      }
      setFocusRequest((current) => ({ key: next, seq: (current?.seq ?? 0) + 1 }));
    },
    overridden,
    needsReason,
    blockedReason,
    savedSeq,
    save,
    submit,
  };
};

export type PopShipmentForm = ReturnType<typeof usePopShipmentForm>;

const itemText = (
  request: InspectionRequestResponse,
  refData: ShipmentRequestRef | undefined,
): string => {
  const code = request.itemCode ?? refData?.itemCode ?? null;
  if (code === null || code === '') return pop.detail.idValue(request.itemId);
  return ps.itemValue(code, request.itemName ?? refData?.itemName ?? '');
};

const popReplacedText = (lot: ShipmentRequestLot | null): string => {
  const replacement = lot?.replacement ?? null;
  if (replacement === null) return replacedText(lot);
  const names: Readonly<Record<string, string>> = s.judgments;
  const judgment =
    replacement.judgment === null
      ? s.judgments.REJECTED
      : (names[replacement.judgment] ?? replacement.judgment);
  return ps.replacedLine(
    replacement.resultRound,
    judgment,
    formatPlantDateTime(replacement.replacedAt) ?? replacement.replacedAt,
    replacement.worker?.workerName ?? '',
    replacement.nonconformanceNo,
  );
};

const sub = (value: ReactNode): ReactNode => <span className="pop-oqc-sub">{value}</span>;

const Summary = ({
  request,
  refData,
  uom,
  state,
  measurements,
}: {
  request: InspectionRequestResponse;
  refData: ShipmentRequestRef | undefined;
  uom: string;
  state: { text: string; tone: PuChipTone };
  measurements: ShipmentMeasurements;
}) => {
  const [planOpen, setPlanOpen] = useState(false);
  const planId = request.inspectionPlanVersionId ?? null;
  const planVersion = usePlanVersion(planId).data;
  const guides = useInspectionGuide(request.inspectionRequestId).data ?? [];
  const planLabel =
    planId === null
      ? ''
      : planVersion === undefined
        ? pop.detail.idValue(planId)
        : pop.detail.planVersion(planVersion.planVersion);
  const qty = (value: number | undefined): string =>
    value === undefined ? '—' : withUom(formatQty(value), uom || null);
  const items: PuBandItem[] = [
    {
      label: bandLabel('file', ps.refs.shipmentRequest),
      value: (
        <span className="pu-mono">
          {request.shipmentRequestNo ?? refData?.shipmentRequestNo ?? '—'}
        </span>
      ),
    },
    {
      label: bandLabel('shield', ps.refs.status),
      value: <PuChip tone={state.tone}>{state.text}</PuChip>,
    },
    {
      label: bandLabel('box', pop.detail.fields.item),
      value: itemText(request, refData),
      wide: true,
    },
    { label: bandLabel('check', ps.target), value: qty(refData?.targetQty) },
    { label: bandLabel('check', ps.picked), value: qty(refData?.pickedQty) },
    ...(refData !== undefined && refData.overQty > 0
      ? [{ label: bandLabel('check', ps.over), value: qty(refData.overQty) }]
      : []),
    {
      label: bandLabel('file', ps.refs.request),
      value: sub(<span className="pu-mono">{request.inspectionRequestNo}</span>),
    },
    { label: bandLabel('list', ps.refs.customer), value: sub(refData?.customerName ?? '—') },
    { label: bandLabel('list', ps.refs.shipTo), value: sub(refData?.shipToName ?? '—') },
    {
      label: bandLabel('file', ps.refs.plan),
      wide: true,
      value: (
        <span className="oqc-vrow">
          {sub(planId == null ? pop.detail.noPlanVersion : pop.detail.planValue(planLabel))}
          {(planId != null || guides.length > 0) && (
            <PuButton
              size="sm"
              onClick={() => {
                setPlanOpen(true);
              }}
            >
              {pop.detail.viewPlan}
            </PuButton>
          )}
        </span>
      ),
    },
    {
      label: bandLabel('clock', ps.refs.requestedAt),
      value: sub(formatDateTime(request.requestedAt)),
    },
  ];

  return (
    <section className="pop-oqc-summary" aria-label={request.inspectionRequestNo}>
      <div className="oqc-band pu-band-stack is-fluid">
        <PuBand grid={4} items={items} label={ps.bandLabel} />
      </div>
      {planOpen && (
        <PopPlanDialog
          inspectionTypeCode={request.inspectionTypeCode}
          planId={planId}
          planLabel={planLabel}
          guides={guides}
          title={ps.refs.plan}
          items={<PlanItems form={measurements} />}
          onClose={() => {
            setPlanOpen(false);
          }}
        />
      )}
    </section>
  );
};

const LotLine = ({
  view,
  refData,
  uom,
}: {
  view: PickedLotView;
  refData: ShipmentRequestRef | undefined;
  uom: string;
}) => {
  const portions = portionsText(refData?.lotOf(view.lot.lotId) ?? null, ps.staging, uom);
  const place = refData?.lotPlaceOf(view.lot.lotId) ?? null;
  const placeText =
    place === null
      ? ''
      : place.warehouseName === null || place.plantName === null
        ? messages.popOqcInspection.bu012.lotLineOnly(place.lineNo)
        : messages.popOqcInspection.bu012.lotPlace(
            place.lineNo,
            place.warehouseName,
            place.plantName,
          );

  return (
    <li className="pop-oqc-shipment-lot">
      <span className="pop-oqc-shipment-lot__no">
        <strong className="pop-oqc-nowrap">{view.lot.lotNo}</strong>{' '}
        <span className="pop-oqc-nowrap">{withUom(formatQty(view.lot.lotQty), uom || null)}</span>
      </span>
      <span className="pop-oqc-shipment-lot__judgment">
        <LotJudgmentChip code={view.judgmentCode} size="md" />
        <span className="pop-oqc-shipment-muted">
          {view.acceptedByLotOqc
            ? s.lots.appliedLotOqc
            : view.appliedSeqNo !== null
              ? s.lots.applied(view.appliedSeqNo)
              : view.judgmentCode === 'SKIPPED'
                ? ''
                : ps.appliedNone}
        </span>
        {view.judgmentCode === 'REJECTED' ? (
          <span className="pop-oqc-shipment-muted">{s.lots.replaceHint}</span>
        ) : null}
      </span>
      {placeText === '' ? null : <span className="pop-oqc-shipment-muted">{placeText}</span>}
      {portions === '' ? null : <span className="pop-oqc-shipment-muted">{portions}</span>}
    </li>
  );
};

const ResultLine = ({
  result,
  lotNoOf,
  replacedIds,
  serials,
}: {
  result: InspectionResultSummaryForward;
  lotNoOf: (lotId: number) => string;
  replacedIds: readonly number[];
  serials: readonly OqcSerialRecord[];
}) => (
  <li className="pop-oqc-shipment-result">
    <span className="pop-oqc-shipment-result__seq">{s.results.seq(result.seqNo)}</span>
    <span className="pop-oqc-shipment-result__body">
      {result.overallJudgmentCode === null ? null : (
        <LotJudgmentChip
          code={
            result.overallJudgmentCode === 'ACCEPTED' ||
            result.overallJudgmentCode === 'REJECTED' ||
            result.overallJudgmentCode === 'HELD'
              ? result.overallJudgmentCode
              : 'NOT_INSPECTED'
          }
        />
      )}
      {result.matchedLotIds.map((lotId) => (
        <Chip
          key={lotId}
          size="sm"
          title={lotNoOf(lotId)}
          className={replacedIds.includes(lotId) ? 'iqc-inbound-chip-inactive' : undefined}
        >
          {lotNoOf(lotId)}
        </Chip>
      ))}
      {(result.reinspectionReasonName ?? result.reinspectionReasonCode) ? (
        <span className="pop-oqc-shipment-muted">
          {s.results.reason(result.reinspectionReasonName ?? result.reinspectionReasonCode ?? '')}
        </span>
      ) : null}
      {serials.length > 0 && (
        <span className="pop-oqc-result-serials" aria-label={ps.results.serials(serials.length)}>
          <span className="pop-oqc-shipment-muted">{ps.results.serials(serials.length)}</span>
          {serials.map((record) => (
            <span key={record.serialNumberId} className="pop-oqc-result-serial">
              <b className="pu-mono">{record.serialNo}</b>
              <PuChip tone={record.finalJudgmentCode === 'OK' ? 'ok' : 'bad'}>
                {record.finalJudgmentCode === 'OK' ? serialText.ok : serialText.ng}
              </PuChip>
            </span>
          ))}
        </span>
      )}
    </span>
    <span className="pop-oqc-shipment-muted">
      {[
        result.inspectorName ?? '—',
        formatPlantDateTime(result.inspectedAt) ?? result.inspectedAt,
      ].join(
        ' · ', // ui-check-ignore: C-13 시안 P0406 결과 줄 「검사자 · 시각」
      )}
    </span>
  </li>
);

export const PopShipmentDetail = ({
  form,
  uomCode,
}: {
  form: PopShipmentForm;
  uomCode: string | null;
}) => {
  const { request, views } = form;
  const [tab, setTab] = useState<'lots' | 'results'>('lots');
  const requestId = request?.inspectionRequestId ?? null;
  const [entrySeg, setEntrySegState] = useState<'match' | 'items'>('match');
  const pickPad = form.pickPad;
  const setEntrySeg = (next: 'match' | 'items'): void => {
    setEntrySegState(next);
    if (next !== 'items') pickPad(null);
  };
  useEffect(() => {
    setTab('lots');
    setEntrySegState('match');
  }, [requestId]);
  const hasResults = form.results.length > 0;
  useEffect(() => {
    if (!hasResults) setTab('lots');
  }, [hasResults]);
  const savedRuleCode = ruleCodeOf(form.save.error);
  useEffect(() => {
    if (
      savedRuleCode === 'MATCHED_LOT_REQUIRED' ||
      savedRuleCode === 'REINSPECTION_REASON_REQUIRED'
    ) {
      setEntrySegState('match');
      pickPad(null);
    }
  }, [savedRuleCode, pickPad]);
  const lotsFit = useFitPage(views?.active ?? [], false, requestId);
  const resultsFit = useFitPage(
    [...form.results].sort((a, b) => a.seqNo - b.seqNo),
    false,
    requestId,
  );
  const matchFit = useFitPage(views?.active ?? [], false, requestId);
  const itemsFit = useFitPage(form.measurements.rows, true, requestId);
  const focusedSeq = useRef(0);
  const focusRequest = form.focusRequest;
  useEffect(() => {
    if (focusRequest === null || focusedSeq.current === focusRequest.seq) return;
    if (entrySeg !== 'items') return;
    const rows = form.measurements.rows;
    const visible = itemsFit.items;
    if (visible.some((row) => row.key === focusRequest.key)) {
      if (focusPadInput(focusRequest.key)) focusedSeq.current = focusRequest.seq;
      return;
    }
    const wanted = rows.findIndex((row) => row.key === focusRequest.key);
    const first = visible[0] === undefined ? -1 : rows.indexOf(visible[0]);
    if (wanted < 0 || first < 0) return;
    const step = wanted > first ? 1 : -1;
    const page = itemsFit.page + step;
    if (page < 1 || page > itemsFit.pages) {
      focusedSeq.current = focusRequest.seq;
      return;
    }
    itemsFit.setPage(page);
  });
  const serialRecords = useOqcSerialRecords(requestId, true).data ?? [];
  if (request === undefined || views === null) {
    return <p className="field-note">{pop.detail.loading}</p>;
  }

  const uom = request.uomCode ?? uomCode ?? '';
  const refData = form.ref;
  const lots = request.lots ?? [];
  const lotNoOf = (lotId: number): string =>
    lots.find((lot) => lot.lotId === lotId)?.lotNo ?? String(lotId);
  const replacedIds = views.replaced.map((lot) => lot.lotId);
  const overview = overviewOfViews(request.statusCode, views.active);
  const pickedTotal = views.active.reduce((sum, view) => sum + view.lot.lotQty, 0);
  const skipped = request.statusCode === 'SKIPPED';
  const ruleCode = savedRuleCode;
  const tabLabel = `${ps.lotsTitle} · ${s.results.title}`;
  const shownTab = hasResults ? tab : 'lots';
  const split = form.judgedOpen || !OPEN_STATUSES.includes(request.statusCode);
  const itemCount = form.measurements.rows.filter((row) => row.sampleNo === 1).length;
  const hasItemsSeg = itemCount > 0 || form.measurements.loadError !== null;
  const seg = hasItemsSeg ? entrySeg : 'match';
  const entryTitle = form.judgedOpen
    ? ps.form.reinspectHeading(form.seqNo)
    : ps.form.heading(form.seqNo);
  const matchSegLabel = `${ps.form.match.matchHeading} · ${s.drawer.judgmentHeading}`;

  const lotsBody = (
    <>
      {views.active.length === 0 && views.replaced.length === 0 ? (
        OPEN_STATUSES.includes(request.statusCode) ? (
          <PuNote tone="warn">{ps.form.noLots}</PuNote>
        ) : (
          <p className="pop-oqc-empty-row">{ps.lotsEmpty}</p>
        )
      ) : (
        <ul ref={lotsFit.fitRef} className="pop-oqc-shipment-lots pu-fit">
          {lotsFit.items.map((view) => (
            <LotLine key={view.lot.lotId} view={view} refData={refData} uom={uom} />
          ))}
        </ul>
      )}
      {views.replaced.length === 0 ? null : (
        <>
          <p className="pop-oqc-shipment-muted pop-oqc-shipment-replaced-head">
            <Icon name="swap_horiz" size={20} aria-hidden />
            {ps.lotsReplacedHeading}
          </p>
          <ul className="pop-oqc-shipment-lots pop-oqc-shipment-lots--replaced">
            {views.replaced.map((lot) => (
              <li key={lot.lotId} className="pop-oqc-shipment-lot">
                <span className="pop-oqc-shipment-lot__no">
                  <s className="pop-oqc-nowrap">{lot.lotNo}</s>{' '}
                  <span className="pop-oqc-nowrap">
                    {withUom(formatQty(lot.lotQty), uom || null)}
                  </span>
                </span>
                <Chip size="md">{s.lots.replaced}</Chip>
                <span className="pop-oqc-shipment-muted">
                  {popReplacedText(refData?.lotOf(lot.lotId) ?? null)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
  const resultsBody =
    form.results.length === 0 ? (
      <p className="pop-oqc-empty-row">{s.results.empty}</p>
    ) : (
      <ul ref={resultsFit.fitRef} className="pop-oqc-shipment-results pu-fit">
        {resultsFit.items.map((result) => (
          <ResultLine
            key={result.inspectionResultId}
            result={result}
            lotNoOf={lotNoOf}
            replacedIds={replacedIds}
            serials={serialRecords.filter(
              (record) => record.inspectionResultId === result.inspectionResultId,
            )}
          />
        ))}
      </ul>
    );
  const lotsCount =
    views.active.length > 0 ? (
      <>
        {' '}
        <PuCount tone="primary">{views.active.length}</PuCount>
      </>
    ) : null;
  const resultsCount = hasResults ? (
    <>
      {' '}
      <PuCount tone="primary">{form.results.length}</PuCount>
    </>
  ) : null;
  const lotsTotal =
    views.active.length > 0 ? (
      <span className="pop-oqc-shipment-muted">
        {s.lots.total(withUom(formatQty(pickedTotal), uom || null))}
      </span>
    ) : null;

  return (
    <div className="pop-oqc-shipment">
      <Summary
        request={request}
        refData={refData}
        uom={uom}
        state={shipmentStateChip(request.statusCode, overview)}
        measurements={form.measurements}
      />
      {skipped && (
        <p className="field-note pop-oqc-shipment-note">
          <Icon name="fast_forward" size={20} aria-hidden />
          <span>{`${s.skipped} ${s.skippedMore}`}</span>
        </p>
      )}
      {split ? (
        <div
          className={form.entryOpen ? 'pop-oqc-shipment-split is-entry' : 'pop-oqc-shipment-split'}
        >
          <section className="pop-oqc-shipment-box pop-oqc-shipment__col" aria-label={ps.lotsTitle}>
            <div className="pop-oqc-shipment-box__head">
              <h2 className="pop-oqc-shipment-box__title">
                {ps.lotsTitle}
                {lotsCount}
              </h2>
              <span className="pop-oqc-shipment-gap" />
              {lotsTotal}
              {lotsFit.pager(ps.lotsTitle)}
            </div>
            {lotsBody}
          </section>
          <section
            className="pop-oqc-shipment-box pop-oqc-shipment__col"
            aria-label={s.results.title}
          >
            <div className="pop-oqc-shipment-box__head">
              <h2 className="pop-oqc-shipment-box__title">
                {s.results.title}
                {resultsCount}
              </h2>
              <span className="pop-oqc-shipment-gap" />
              {resultsFit.pager(s.results.title)}
            </div>
            {resultsBody}
          </section>
        </div>
      ) : (
        <section
          className="pop-oqc-shipment-box pop-oqc-shipment__col"
          aria-label={hasResults ? tabLabel : ps.lotsTitle}
        >
          <div className="pop-oqc-shipment-box__head">
            {hasResults ? (
              <PuSeg
                label={tabLabel}
                value={tab}
                onChange={setTab}
                options={[
                  {
                    value: 'lots',
                    label: (
                      <>
                        {ps.lotsTitle}
                        {lotsCount}
                      </>
                    ),
                  },
                  {
                    value: 'results',
                    label: (
                      <>
                        {s.results.title}
                        {resultsCount}
                      </>
                    ),
                  },
                ]}
              />
            ) : (
              <h2 className="pop-oqc-shipment-box__title">
                {ps.lotsTitle}
                {lotsCount}
              </h2>
            )}
            <span className="pop-oqc-shipment-gap" />
            {shownTab === 'lots' && lotsTotal}
            {shownTab === 'lots' ? lotsFit.pager(ps.lotsTitle) : resultsFit.pager(s.results.title)}
          </div>
          {shownTab === 'lots' ? lotsBody : resultsBody}
        </section>
      )}

      {form.entryOpen ? (
        <PuSection
          title={entryTitle}
          label={entryTitle}
          className="pop-oqc-entry-card"
          meta={
            seg === 'items'
              ? itemsFit.pager(itemsText.heading)
              : matchFit.pager(ps.form.match.matchHeading)
          }
          head={
            hasItemsSeg ? (
              <PuSeg
                label={entryTitle}
                value={seg}
                onChange={setEntrySeg}
                options={[
                  { value: 'match', label: matchSegLabel },
                  {
                    value: 'items',
                    label: (
                      <>
                        {itemsText.heading} <PuCount tone="primary">{itemCount}</PuCount>
                      </>
                    ),
                  },
                ]}
              />
            ) : undefined
          }
        >
          {form.measurements.xrfPartCount === 0 ? null : (
            <PuNote>{tXrf.onWeb(form.measurements.xrfPartCount)}</PuNote>
          )}
          {seg === 'items' ? (
            <PopMeasurements
              form={form.measurements}
              locked={form.save.isSaving}
              page={itemsFit.items}
              fitRef={itemsFit.fitRef}
              padKey={form.padKey}
              onPadPick={form.pickPad}
              onPadEnter={form.goNextPad}
            />
          ) : (
            <div className="pop-oqc-entry">
              <PopLotMatch
                views={views.active}
                page={matchFit.items}
                fitRef={matchFit.fitRef}
                results={form.results}
                uom={uom}
                value={form.matched}
                disabled={form.save.isSaving}
                error={
                  ruleCode === 'MATCHED_LOT_REQUIRED'
                    ? s.drawer.ruleErrors.MATCHED_LOT_REQUIRED
                    : null
                }
                onChange={form.setMatched}
              />
              <div className="pop-oqc-entry__col">
                <PuField label={s.drawer.judgmentHeading} required>
                  <PuTiles
                    label={s.drawer.judgmentHeading}
                    cols={3}
                    value={form.judgment}
                    disabled={form.save.isSaving}
                    options={SHIPMENT_JUDGMENTS.map((code) => ({
                      value: code,
                      label: s.judgments[code],
                      judge: judgeOf(code),
                    }))}
                    onChange={form.setJudgment}
                  />
                </PuField>
                {form.needsReason && form.judgment !== null ? (
                  <ReinspectionReasonField
                    overridden={form.overridden}
                    lotNoOf={lotNoOf}
                    judgmentCode={form.judgment}
                    value={form.reason}
                    error={
                      ruleCode === 'REINSPECTION_REASON_REQUIRED'
                        ? s.drawer.ruleErrors.REINSPECTION_REASON_REQUIRED
                        : null
                    }
                    disabled={form.save.isSaving}
                    onChange={form.setReason}
                    text={s.drawer}
                    lotLabel={(lotNo) => lotNo}
                  />
                ) : null}
              </div>
            </div>
          )}
          {form.serialOpen && (
            <PopSerialDialog
              inspectionRequestId={request.inspectionRequestId}
              itemId={request.itemId}
              rows={form.serialRows}
              onChange={form.setSerialRows}
              disabled={form.save.isSaving}
              onClose={() => {
                form.setSerialOpen(false);
              }}
            />
          )}
        </PuSection>
      ) : null}
    </div>
  );
};

const PlanItems = ({ form }: { form: ShipmentMeasurements }) => {
  const uoms = useUomLookup();
  const items = form.rows.filter((row) => row.sampleNo === 1);
  if (form.loadError === null && items.length === 0) return null;
  return (
    <PuField label={itemsText.heading}>
      {form.loadError !== null ? (
        <QueueLoadErrorBanner error={toApiError(form.loadError)} onRetry={form.retry} />
      ) : (
        <Paged list={items} size={PLAN_PAGE} label={itemsText.heading}>
          {(page) => (
            <div className="pu-table-wrap">
              <table className="pu-table" aria-label={itemsText.heading}>
                <thead>
                  <tr>
                    <th scope="col" className="fit num">
                      {itemsText.columns.no}
                    </th>
                    <th scope="col">{itemsText.columns.item}</th>
                    <th scope="col" className="fit">
                      {itemsText.columns.spec}
                    </th>
                    <th scope="col" className="fit num">
                      {measureText.columns.sample}
                    </th>
                    <th scope="col" className="fit">
                      {itemsText.autoJudgment}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {page.map((row) => (
                    <tr key={row.inspectionItemSpecId}>
                      <td className="fit num">{row.displayNo}</td>
                      <td className="pop-oqc-wrap">{row.itemName}</td>
                      <td className="fit">
                        {describeSpec(row.spec, uoms.codeOf(row.spec.uomId ?? undefined))}
                      </td>
                      <td className="fit num">{row.sampleCount}</td>
                      <td className="fit">{row.automaticJudgment ? <PuIcon name="ok" /> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Paged>
      )}
    </PuField>
  );
};

const PLAN_PAGE = 5;

const useFitPage = <T,>(list: readonly T[], table: boolean, resetKey: unknown) => {
  const fit = useFitPages(list, { table, resetKey });
  return {
    fitRef: fit.fitRef,
    items: fit.items,
    page: fit.page,
    pages: fit.pages,
    setPage: fit.setPage,
    pager: (label: string) => (
      <PuPager
        total={fit.total}
        page={fit.page}
        pages={fit.pages}
        onPage={fit.setPage}
        label={label}
        showTotal={false}
      />
    ),
  };
};

const Paged = <T,>({
  list,
  size,
  label,
  children,
}: {
  list: readonly T[];
  size: number;
  label: string;
  children: (page: T[]) => ReactNode;
}) => {
  const paged = useClientPage(list, size);
  return (
    <>
      {children(paged.items)}
      <PuPager
        total={paged.total}
        page={paged.page}
        pages={paged.pages}
        onPage={paged.setPage}
        label={label}
      />
    </>
  );
};

const PopLotMatch = ({
  views,
  page,
  fitRef,
  results,
  uom,
  value,
  disabled,
  error,
  onChange,
}: {
  views: readonly PickedLotView[];
  page: readonly PickedLotView[];
  fitRef: PuFitRef;
  results: readonly InspectionResultSummaryForward[];
  uom: string;
  value: readonly number[];
  disabled: boolean;
  error: string | null;
  onChange: (next: number[]) => void;
}) => {
  const ids = views.map((view) => view.lot.lotId);

  return (
    <PuField
      label={ps.form.match.matchHeading}
      required
      aside={
        <span className="pop-oqc-match-actions">
          <PuButton
            size="sm"
            disabled={disabled || value.length === ids.length}
            onClick={() => onChange(ids)}
          >
            {ps.form.match.selectAll}
          </PuButton>
          <PuButton
            size="sm"
            disabled={disabled || value.length === 0}
            onClick={() => onChange([])}
          >
            {ps.form.match.selectNone}
          </PuButton>
        </span>
      }
    >
      <ul ref={fitRef} className="pop-oqc-match pu-fit">
        {page.map((view) => {
          const { lot } = view;
          const checked = value.includes(lot.lotId);
          const also = results
            .filter((result) => result.matchedLotIds.includes(lot.lotId))
            .map((result) => String(result.seqNo));
          return (
            <li key={lot.lotId}>
              <label className="pu-check">
                <input
                  type="checkbox"
                  aria-label={lot.lotNo}
                  checked={checked}
                  disabled={disabled}
                  onChange={() =>
                    onChange(
                      checked
                        ? value.filter((id) => id !== lot.lotId)
                        : ids.filter((id) => id === lot.lotId || value.includes(id)),
                    )
                  }
                />
                <b className="pu-mono pop-oqc-lotno">{lot.lotNo}</b>
                <span className="pop-oqc-nowrap">
                  {withUom(formatQty(lot.lotQty), uom || null)}
                </span>
                {lot.package != null && (
                  <span className="pop-oqc-shipment-muted">{formatPackage(lot.package)}</span>
                )}
              </label>
              <LotJudgmentChip code={view.judgmentCode} />
              {also.length > 0 && (
                <span className="pop-oqc-shipment-muted">
                  {s.drawer.alsoMatched(also.join(', '))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {error !== null && <PuNote tone="bad">{error}</PuNote>}
    </PuField>
  );
};

const PopMeasurements = ({
  form,
  locked,
  page,
  fitRef,
  padKey,
  onPadPick,
  onPadEnter,
}: {
  form: ShipmentMeasurements;
  locked: boolean;
  page: ShipmentMeasurements['rows'];
  fitRef: PuFitRef;
  padKey: string | null;
  onPadPick: (key: string) => void;
  onPadEnter: (key: string) => void;
}) => {
  if (form.rows.length > 0) {
    return (
      <div ref={fitRef} className="pu-fit pop-oqc-items">
        <ShipmentMeasurementSection
          form={form}
          locked={locked}
          visibleRows={page}
          targetKey={padKey}
          onValueFocus={onPadPick}
          onValueEnter={onPadEnter}
        />
      </div>
    );
  }
  if (!form.hasPlan || form.isLoading) {
    return <ShipmentMeasurementSection form={form} locked={locked} />;
  }
  if (form.loadError === null) return null;
  return (
    <PuField label={itemsText.heading}>
      <QueueLoadErrorBanner error={toApiError(form.loadError)} onRetry={form.retry} />
    </PuField>
  );
};

export const PopShipmentBar = ({ form }: { form: PopShipmentForm }) => {
  const { blockedReason, save, savedSeq } = form;
  const navigate = useNavigate();
  const shipmentRequestNo = form.request?.shipmentRequestNo ?? form.ref?.shipmentRequestNo ?? null;
  const passed =
    form.views !== null &&
    form.views.active.length > 0 &&
    form.views.active.every(
      (view) => view.judgmentCode === 'ACCEPTED' || view.judgmentCode === 'SKIPPED',
    );
  const ruleCode = ruleCodeOf(save.error);
  const canSave = blockedReason === null && !save.isSaving;
  const noteId = useId();

  const note = save.isSaving ? (
    <p className="pop-oqc-bar-note">{ps.bar.saving}</p>
  ) : savedSeq !== null ? (
    <p className="pop-oqc-bar-note pop-oqc-bar-note--success">
      <Icon name="check_circle" size={24} aria-hidden />
      <span>{ps.bar.saved(savedSeq)}</span>
    </p>
  ) : ruleCode === 'CONFIRMED_BY_SHIPMENT_COMPLETION' ? (
    <p className="pop-oqc-bar-note pop-oqc-bar-note--blocked">
      <Icon name="error" size={24} aria-hidden />
      <span>{s.drawer.confirmedByShipment}</span>
    </p>
  ) : ruleCode === 'MATCHED_LOT_REQUIRED' || ruleCode === 'REINSPECTION_REASON_REQUIRED' ? (
    <p className="pop-oqc-bar-note pop-oqc-bar-note--blocked">
      <Icon name="error" size={24} aria-hidden />
      <span>{s.drawer.ruleErrors[ruleCode]}</span>
    </p>
  ) : save.error !== null ? (
    <SaveErrorBanner error={save.error} onReload={() => void form.query.refetch()} />
  ) : blockedReason !== null ? (
    <p
      className={puCx(
        'pop-oqc-bar-note pop-oqc-bar-note--blocked',
        blockedReason === ps.bar.blocked.measurement && 'is-shown',
      )}
    >
      <Icon name="info" size={24} aria-hidden />
      <span>{blockedReason}</span>
    </p>
  ) : (
    <p className="pop-oqc-bar-note pop-oqc-bar-note--ready">
      <Icon name="check_circle" size={24} aria-hidden />
      <span>{ps.bar.ready}</span>
    </p>
  );

  if (form.writable && !form.entryOpen) {
    return (
      <PuActionBar
        lead={
          <div className="pop-action-note" aria-live="polite">
            {savedSeq === null ? null : (
              <p className="pop-oqc-bar-note pop-oqc-bar-note--success">
                <Icon name="check_circle" size={24} aria-hidden />
                <span>{ps.bar.saved(savedSeq)}</span>
              </p>
            )}
          </div>
        }
      >
        {passed && shipmentRequestNo !== null ? (
          <>
            <PuButton onClick={form.reinspect}>{ps.bar.reinspect}</PuButton>
            <PuButton
              variant="primary"
              icon="arrow"
              onClick={() => {
                void navigate(`/pop/shipment-complete?no=${encodeURIComponent(shipmentRequestNo)}`);
              }}
            >
              {ps.bar.goShip}
            </PuButton>
          </>
        ) : (
          <PuButton variant="primary" onClick={form.reinspect}>
            {ps.bar.reinspect}
          </PuButton>
        )}
      </PuActionBar>
    );
  }

  return (
    <PuActionBar
      lead={
        <div id={noteId} className="pop-action-note" aria-live="polite">
          {note}
        </div>
      }
    >
      {form.judgedOpen && (
        <PuButton disabled={save.isSaving} onClick={form.cancelReinspect}>
          {messages.common.cancel}
        </PuButton>
      )}
      {form.writable && (
        <PuButton
          disabled={save.isSaving}
          onClick={() => {
            form.setSerialOpen(true);
          }}
        >
          {pop.serial.open}
          {form.serialRows.length > 0 && <PuCount>{form.serialRows.length}</PuCount>}
        </PuButton>
      )}
      <PuButton
        variant="primary"
        disabled={!canSave}
        aria-describedby={canSave ? undefined : noteId}
        onClick={form.submit}
      >
        {save.isSaving ? ps.bar.saving : ps.bar.save}
      </PuButton>
    </PuActionBar>
  );
};
