import { Breadcrumb, Button, Checkbox, EmptyState, Icon, PageHeader, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { InspectionGuideNotice } from '../../patterns/inspection-guide';
import { useOaAccess } from '../../patterns/oa-access';
import {
  DefectReasonRows,
  hasIncompleteDefectRow,
  toDefectInputs,
  useDefectChoices,
  type DefectRowDraft,
} from '../../patterns/defect-reason-rows';
import { LeaveGuardProvider } from '../../patterns/leave-guard';
import { PageNav } from '../../patterns/page-nav';
import { toApiError } from '../../patterns/request';
import { usePageHub } from '../../patterns/page-hub';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { DiscardDialog } from '../routing/leave-guard';
import { DispositionDecisionScreen } from '../disposition-decision/screen';
import { CODE_GROUPS, labelOfCode, toCodeOptions } from './code-options';
import { OqcKindSelect, readKind, withKind } from './kind';
import { LotDefectRecordView } from './lot-defect-record';
import { LotDispositions } from './lot-dispositions';
import {
  LIST_PAGE_SIZES,
  PAGE_SIZE,
  withDraft,
  withJudgmentFilter,
  readFilters,
  readPage,
  readPageSize,
  readSelectedId,
  toListQuery,
  toPageParams,
  toSearchParams,
  toPageSizeParams,
  URL_KEYS,
  type QueueFilters,
} from './filters';
import { QueueLoadErrorBanner } from './load-error-banner';
import { toPageView } from './pagination';
import { EMPTY_QUANTITY_DRAFT, toSendableNumber, type QuantityDraft } from './quantity-draft';
import {
  autoFillJudgmentOf,
  expectedJudgmentOf,
  JudgmentReasonNote,
  remainingAcceptedOf,
  needsJudgmentChangeReason,
} from './judgment-change';
import { useSamplingRule } from '../iqc-inspection/queries';
import { sampleQtyOf } from '../iqc-inspection/sample-qty';
import {
  useAcceptanceNumber,
  useCodeValues,
  useInspectionQueue,
  useInspectionRequestDetail,
  useInspectionRounds,
  useOqcSerialRecords,
  usePickedLotNumbers,
  useSaveInspectionResult,
} from './queries';
import { plantTodayRange } from '../parts-iqc-inspection/today';
import { JudgmentFilter } from './judgment-filter';
import { QueueDetailFilters } from './queue-detail-filters';
import { QueueListTable } from './queue-list-table';
import {
  LOT_TARGET,
  lotBlockedText,
  lotQuantityDraft,
  needsLotReinspectionReason,
  toLotJudgment,
  useSaveLotOqc,
} from './lot-oqc-save';
import { LotReinspectionReason } from './lot-reinspection-reason';
import { RequestDetailPane } from './request-detail-pane';
import { ResultFormPane } from './result-form-pane';
import { RoundHistory } from './round-history';
import { SerialJudgments } from './serial-judgments';
import { SerialOpenByScan } from './serial-open-by-scan';
import { SerialRecords } from './serial-records';
import {
  checkScannedSerial,
  serialBlockedReason,
  toSerialInputs,
  toSerialRow,
  type SerialRow,
} from './serials';
import { InspectionHistoryPanel, useInspectionHistory } from '../inspection-history/panel';
import { latestRound } from './types';
import { useItemNames, useLotNumbers } from './reference-lookup';
import { useUomLookup } from './uom-lookup';
import { isShipmentOqc } from './shipment-oqc';
import { ShipmentOqcDetail } from './shipment-oqc-detail';
import { ManualDetailSwitch, ManualInspectionAdd } from '../manual-inspection/entry';
import { targetSignatureOf, type WriteTargetSignature } from './write-target';
import {
  CODE_GROUPS as PQC_CODE_GROUPS,
  toCodeOptions as toItemCodeOptions,
} from '../pqc-inspection/code-options';
import {
  EMPTY_MEASUREMENT_DRAFT,
  hasValueError,
  isAllJudged,
  judgedCount,
  toMeasurementDrafts,
  toMeasurementInputs,
  withJudgment,
  withMeasuredValue,
  type MeasurementDrafts,
} from '../pqc-inspection/measurement-draft';
import { toMeasurementRows } from '../pqc-inspection/measurement-rows';
import { useInspectionItemSpecs } from '../pqc-inspection/queries';
import { useRoundMeasurements } from '../pqc-panel/queries';
import { WebItemTable } from '../pqc-panel/web-item-table';
import {
  hasInvalidXrf,
  xrfFormOf,
  xrfJudgmentOf,
  emptyXrfPartCount,
  hasPartialXrf,
  xrfMeasurementsOf,
  xrfPartsOfSpecs,
  xrfSummaryOf,
  type XrfForm,
} from '../parts-iqc-inspection/xrf';
import { useXrfReports } from '../parts-iqc-inspection/xrf-report';
import { XrfSection } from '../parts-iqc-inspection/xrf-section';

const t = messages.oqcInspection;
const hubText = messages.common.inspectionHub;
const todayText = messages.partsIqcInspection;
const TODAY_KEY = 'td';
const REJECTED = 'REJECTED';
const ACCEPTED = 'ACCEPTED';
const DRAFT = 'DRAFT';
const referenceT = messages.common.reference;

const OqcInspectionView = ({ kindSelect }: { kindSelect: ReactNode }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const hub = usePageHub();

  const filters = readFilters(searchParams);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);
  const selectedId = readSelectedId(searchParams);

  const todayOnly = searchParams.get(TODAY_KEY) === '1';

  const queue = useInspectionQueue({
    ...toListQuery(filters, page, pageSize),
    ...(todayOnly ? plantTodayRange() : {}),
  });
  const detail = useInspectionRequestDetail(selectedId);
  const rounds = useInspectionRounds(selectedId);
  const lotTargetId =
    detail.data?.inspectionRequestId === selectedId && detail.data.targetTypeCode === LOT_TARGET
      ? (detail.data.lotId ?? null)
      : null;

  const round = latestRound(rounds.data ?? []);

  const [isReinspecting, setIsReinspecting] = useState(false);

  const previousResultId = isReinspecting ? (round?.inspectionResultId ?? null) : null;
  const isReinspectingNow = previousResultId !== null;

  const [isJustSaved, setIsJustSaved] = useState(false);
  const [justSavedDraft, setJustSavedDraft] = useState(false);
  const draftAttemptAt = useRef<string | null>(null);
  const savingKind = useRef<'DRAFT' | 'CONFIRMED'>('CONFIRMED');
  const [edited, setEdited] = useState(false);
  const [itemDrafts, setItemDrafts] = useState<MeasurementDrafts>({});
  const [xrfDrafts, setXrfDrafts] = useState<XrfForm>({});

  const [draft, setDraft] = useState<QuantityDraft>(EMPTY_QUANTITY_DRAFT);

  const judgmentValues = useCodeValues(CODE_GROUPS.overallJudgment);
  const judgmentOptions = toCodeOptions(judgmentValues.data ?? []);
  const isInputLocked = judgmentValues.isSuccess && judgmentOptions.length === 0;

  const [judgment, setJudgment] = useState('');

  const [changeReason, setChangeReason] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [reinspectionReason, setReinspectionReason] = useState('');
  const [defectRows, setDefectRows] = useState<DefectRowDraft[]>([]);

  const [scannedSerial, setScannedSerial] = useState<{
    serialNo: string;
    inspectionRequestIds: number[];
  } | null>(null);
  const [serialDraft, setSerialDraft] = useState<{
    inspectionRequestId: number | null;
    rows: SerialRow[];
  }>({
    inspectionRequestId: null,
    rows: [],
  });
  const serialRows = serialDraft.inspectionRequestId === selectedId ? serialDraft.rows : [];
  const setSerialRows = (rows: SerialRow[]): void =>
    setSerialDraft({ inspectionRequestId: selectedId, rows });

  const acceptance = useAcceptanceNumber(detail.data?.inspectionPlanVersionId ?? null);
  const acceptanceNumber = acceptance.data ?? null;
  const samplingRule = useSamplingRule(detail.data?.inspectionPlanVersionId ?? null);

  const writeTargetRef = useRef<WriteTargetSignature | null>(null);

  const writeTarget = selectedId === null ? null : targetSignatureOf(selectedId, previousResultId);

  const markSaved = (): void => {
    if (writeTargetRef.current === null || writeTargetRef.current !== writeTarget) return;

    writeTargetRef.current = null;
    draftAttemptAt.current = null;
    setJustSavedDraft(savingKind.current === DRAFT);
    setIsJustSaved(true);
    setEdited(false);
    setSerialDraft({ inspectionRequestId: null, rows: [] });
  };
  const save = useSaveInspectionResult(selectedId, markSaved);
  const lotSave = useSaveLotOqc(selectedId, markSaved);
  const activeSave = lotTargetId === null ? save : lotSave;

  const roundId = round?.inspectionResultId ?? null;
  const { acceptedQty, rejectedQty, heldQty } = round ?? {
    acceptedQty: 0,
    rejectedQty: 0,
    heldQty: 0,
  };

  const storedJudgment = round?.overallJudgmentCode ?? '';
  const storedDraftRemarks = round?.statusCode === DRAFT ? round.remarks : '';
  const lastSelectedId = useRef<number | null>(null);

  const draftOf = (
    source: { acceptedQty: number; rejectedQty: number; heldQty: number } | null,
  ): QuantityDraft =>
    source === null
      ? EMPTY_QUANTITY_DRAFT
      : {
          accepted: String(source.acceptedQty),
          rejected: String(source.rejectedQty),
          held: String(source.heldQty),
        };

  useEffect(() => {
    setIsReinspecting(false);
    setJudgment(storedJudgment);
    const keepsReason = lastSelectedId.current === selectedId && round?.statusCode === DRAFT;
    if (!keepsReason) setChangeReason('');
    lastSelectedId.current = selectedId;
    setRejectionReason(storedJudgment === REJECTED ? storedDraftRemarks : '');
    setReinspectionReason('');
    setDefectRows([]);
    setDraft(draftOf(roundId === null ? null : { acceptedQty, rejectedQty, heldQty }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, roundId, acceptedQty, rejectedQty, heldQty, storedJudgment, storedDraftRemarks]);

  useEffect(() => {
    writeTargetRef.current = null;
    draftAttemptAt.current = null;
    setIsJustSaved(false);
    setEdited(false);
  }, [selectedId]);

  const rows = queue.data?.rows ?? [];
  const pageView = toPageView(queue.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const applyFilters = (next: QueueFilters): void => {
    const params = toSearchParams(next);
    if (selectedId !== null) params.set(URL_KEYS.selected, String(selectedId));
    if (pageSize !== PAGE_SIZE) params.set(URL_KEYS.size, String(pageSize));
    if (todayOnly) params.set(TODAY_KEY, '1');
    setSearchParams(params);
  };

  const toggleToday = (on: boolean): void => {
    const next = new URLSearchParams(searchParams);
    next.delete(URL_KEYS.page);
    if (on) next.set(TODAY_KEY, '1');
    else next.delete(TODAY_KEY);
    setSearchParams(next);
  };

  const goToPage = (next: number): void => {
    setSearchParams(toPageParams(searchParams, next));
  };

  const openBySerial: Parameters<typeof SerialOpenByScan>[0]['onOpen'] = (
    inspectionRequestId,
    scan,
  ) => {
    const fits =
      checkScannedSerial(scan, { inspectionRequestId, itemId: scan.itemId, rows: [] }) === null;
    moveTo(inspectionRequestId, () => {
      setSerialDraft({ inspectionRequestId, rows: fits ? [toSerialRow(scan)] : [] });
    });
    setScannedSerial({
      serialNo: scan.serialNo,
      inspectionRequestIds: scan.pickedRequests.map((request) => request.inspectionRequestId),
    });
  };

  const openByLot = (inspectionRequestId: number): void => {
    moveTo(inspectionRequestId, () => setScannedSerial(null));
  };

  const openRequest = (inspectionRequestId: number | null): void => {
    const next = new URLSearchParams(searchParams);
    if (inspectionRequestId === null) next.delete(URL_KEYS.selected);
    else next.set(URL_KEYS.selected, String(inspectionRequestId));
    setSearchParams(next);
  };

  const [leaveTo, setLeaveTo] = useState<{
    to: number | null;
    apply?: () => void;
    href?: string;
  } | null>(null);
  useEffect(() => {
    setLeaveTo(null);
  }, [selectedId]);
  const go = (to: number | null, apply?: () => void): void => {
    apply?.();
    openRequest(to);
  };
  const navigate = useNavigate();
  const leaveFor = (href: string): void => {
    if (selectedId !== null && hasUnsavedInput) {
      setLeaveTo({ to: selectedId, href });
      return;
    }
    void navigate(href);
  };
  const moveTo = (to: number | null, apply?: () => void): void => {
    if (to === selectedId) {
      apply?.();
      return;
    }
    if (selectedId !== null && hasUnsavedInput) {
      setLeaveTo(apply === undefined ? { to } : { to, apply });
      return;
    }
    go(to, apply);
  };
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:oqc-inspection:split');
  const layout = useSplitOrientation('omf-mes:inspection-hub:split-orientation');
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    detail: split.detail,
    layout: layout.control,
  };

  const select = (inspectionRequestId: number): void => {
    moveTo(inspectionRequestId === selectedId ? null : inspectionRequestId);
  };

  const emptyContent = queue.isError ? (
    <p className="field-note">{t.queue.unavailable}</p>
  ) : queue.isPending ? (
    <p className="field-note">{t.queue.loading}</p>
  ) : pageView.isBeyondLast ? (
    <p className="field-note">
      {t.pageNav.beyondLast}{' '}
      <Button variant="outlined" size="sm" onClick={() => goToPage(1)}>
        {t.pageNav.toFirstPage}
      </Button>
    </p>
  ) : (
    <EmptyState
      size="sm"
      live
      icon={
        <span className="inspection-standard-empty-icon">
          <Icon name="assignment" size={20} />
        </span>
      }
      title={t.queue.empty}
      description={t.queue.emptyHint}
    />
  );

  const newRoundQty =
    lotTargetId === null
      ? sampleQtyOf(detail.data?.targetQty ?? 0, samplingRule.data ?? null)
      : (detail.data?.targetQty ?? 0);
  const inspectedQty = isReinspectingNow ? newRoundQty : (round?.inspectedQty ?? newRoundQty);

  const isOpenRound = isReinspectingNow || round === null;
  const editingDraft = !isReinspectingNow && round?.statusCode === DRAFT;
  const isEditable = isOpenRound || editingDraft;
  const xrfReports = useXrfReports(
    editingDraft && round !== null ? round.inspectionResultId : null,
  );
  const activeSerialRows = editingDraft ? [] : serialRows;
  const [prefilledAccepted, setPrefilledAccepted] = useState('');
  const isTargetLoaded =
    detail.data?.inspectionRequestId === selectedId &&
    !rounds.isPending &&
    (detail.data.inspectionPlanVersionId === null || !samplingRule.isPending);
  useEffect(() => {
    if (!isOpenRound || !isTargetLoaded || inspectedQty <= 0) return;
    const accepted = String(inspectedQty);
    setPrefilledAccepted(accepted);
    setDraft((current) =>
      current.accepted === '' && current.rejected === '' && current.held === ''
        ? { ...current, accepted }
        : current,
    );
  }, [selectedId, isOpenRound, isTargetLoaded, inspectedQty]);
  const autoFilledJudgment = useRef<string | null>(null);

  const planVersionId = detail.data?.inspectionPlanVersionId ?? null;
  const itemSpecs = useInspectionItemSpecs(planVersionId);
  const defectChoices = useDefectChoices(planVersionId, lotTargetId !== null && isEditable);
  const measurementRoundId = isReinspectingNow ? null : roundId;
  const savedMeasurements = useRoundMeasurements(measurementRoundId);
  const itemRows = toMeasurementRows(
    itemSpecs.data ?? [],
    measurementRoundId === null ? [] : (savedMeasurements.data ?? []),
  );
  const xrfParts = xrfPartsOfSpecs(itemSpecs.data ?? []);
  const itemJudgmentOptions = toItemCodeOptions(
    useCodeValues(PQC_CODE_GROUPS.measurementJudgment).data ?? [],
  );
  const itemsReady = measurementRoundId === null || savedMeasurements.isSuccess;
  const itemsKey = itemsReady
    ? `${String(selectedId)}#${itemRows.map((row) => row.key).join('|')}#${String(measurementRoundId)}`
    : null;
  const restoredItemsKey = useRef<string | null>(null);
  useEffect(() => {
    if (itemsKey === null || restoredItemsKey.current === itemsKey) return;
    restoredItemsKey.current = itemsKey;
    setItemDrafts(toMeasurementDrafts(itemRows));
    setXrfDrafts(xrfFormOf(measurementRoundId === null ? [] : (savedMeasurements.data ?? [])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey]);
  const itemRejectedIn = (drafts: MeasurementDrafts, xrf: XrfForm): boolean =>
    itemRows.some((row) => drafts[row.key]?.judgment === REJECTED) ||
    xrfJudgmentOf(xrfSummaryOf(xrfParts, xrf)) === REJECTED;

  const lotAutoJudgmentOf = (items: MeasurementDrafts, xrf: XrfForm): string | null =>
    itemRows.length + xrfParts.length > 0 &&
    isAllJudged(itemRows, items) &&
    xrfSummaryOf(xrfParts, xrf).missing === 0
      ? ACCEPTED
      : null;
  const autoJudgmentOf = (
    nextDraft: QuantityDraft,
    nextItems: MeasurementDrafts,
    nextXrf: XrfForm = xrfDrafts,
  ): string | null =>
    itemRejectedIn(nextItems, nextXrf)
      ? REJECTED
      : lotTargetId !== null
        ? lotAutoJudgmentOf(nextItems, nextXrf)
        : autoFillJudgmentOf(nextDraft, acceptanceNumber, inspectedQty);
  const applyAuto = (
    nextDraft: QuantityDraft,
    nextItems: MeasurementDrafts,
    nextXrf: XrfForm = xrfDrafts,
  ): void => {
    if (!isEditable) return;
    const expected = autoJudgmentOf(nextDraft, nextItems, nextXrf);
    if (expected !== null) {
      autoFilledJudgment.current = expected;
      setJudgment(expected);
    } else if (autoFilledJudgment.current !== null && judgment === autoFilledJudgment.current) {
      autoFilledJudgment.current = null;
      setJudgment('');
    }
  };
  const changeItems = (next: MeasurementDrafts): void => {
    setEdited(true);
    setItemDrafts(next);
    applyAuto(draft, next);
  };
  const changeXrf = (next: XrfForm): void => {
    setEdited(true);
    setXrfDrafts(next);
    applyAuto(draft, itemDrafts, next);
  };
  const unjudgedItemCount =
    itemRows.length - judgedCount(itemRows, itemDrafts) + emptyXrfPartCount(xrfParts, xrfDrafts);
  const xrfExceeded = xrfJudgmentOf(xrfSummaryOf(xrfParts, xrfDrafts)) === REJECTED;
  const quantityExpected =
    isEditable && lotTargetId === null ? expectedJudgmentOf(draft, acceptanceNumber) : null;
  const expectedJudgment =
    xrfExceeded && (quantityExpected !== null || (isEditable && lotTargetId !== null))
      ? REJECTED
      : quantityExpected;
  const shownDraft =
    lotTargetId !== null && isEditable ? lotQuantityDraft(judgment, inspectedQty) : draft;
  const lotNeedsReason =
    lotTargetId !== null &&
    isReinspectingNow &&
    needsLotReinspectionReason(round?.overallJudgmentCode);
  const acceptsRejectedItem =
    isEditable &&
    lotTargetId !== null &&
    judgment === ACCEPTED &&
    itemRejectedIn(itemDrafts, xrfDrafts);
  const needsChangeReason =
    needsJudgmentChangeReason(judgment, expectedJudgment) || acceptsRejectedItem;

  const changeDraftAndJudge = (typed: QuantityDraft): void => {
    const lossChanged = typed.rejected !== draft.rejected || typed.held !== draft.held;
    const recalculated =
      typed.accepted === draft.accepted && lossChanged
        ? remainingAcceptedOf(typed, inspectedQty)
        : null;
    const next = recalculated === null ? typed : { ...typed, accepted: recalculated };
    setEdited(true);
    setDraft(next);
    applyAuto(next, itemDrafts);
  };

  const hasUnsavedInput =
    (isEditable && edited) ||
    (isOpenRound &&
      (draft.accepted !== prefilledAccepted ||
        draft.rejected !== '' ||
        draft.held !== '' ||
        judgment !== '' ||
        changeReason.trim() !== '' ||
        reinspectionReason !== '' ||
        defectRows.length > 0 ||
        activeSerialRows.length > 0));

  const itemNames = useItemNames([...rows.map((row) => row.itemId), detail.data?.itemId]);
  const lotNumbers = useLotNumbers([detail.data?.lotId]);
  const uoms = useUomLookup();
  const uomCode = uoms.codeOf(detail.data?.uomId);

  const oaAccess = useOaAccess();
  const isOa = oaAccess === 'oa';
  const isShipmentTarget = detail.data?.targetTypeCode === 'SHIPMENT_REQUEST';
  const unitRecords = useOqcSerialRecords(selectedId, isOa && isShipmentTarget);
  const serialRecordCount = useOqcSerialRecords(selectedId, isShipmentTarget).data?.length;
  const pickedLots = usePickedLotNumbers(
    oaAccess !== 'checking' && !isOa && isShipmentTarget && detail.data?.lotId == null
      ? (detail.data?.targetId ?? null)
      : null,
    detail.data?.itemId ?? 0,
  );
  const listOrUnregistered = (values: readonly string[]): string => {
    const [first] = values;
    if (first === undefined) return t.detail.unregistered;
    return values.length === 1 ? first : t.detail.more(first, values.length - 1);
  };
  const unitFact = ((): { kind: 'serial' | 'lot'; value: string } | undefined => {
    if (isOa && isShipmentTarget) {
      const scanned =
        selectedId !== null && scannedSerial?.inspectionRequestIds.includes(selectedId) === true
          ? [scannedSerial.serialNo]
          : [];
      const recorded = (unitRecords.data ?? []).map((record) => record.serialNo);
      const values = [...new Set([...scanned, ...recorded])];
      if (values.length === 0 && unitRecords.isPending && unitRecords.fetchStatus !== 'idle')
        return { kind: 'serial', value: referenceT.loading };
      if (values.length === 0 && unitRecords.isError)
        return { kind: 'serial', value: referenceT.failed };
      return { kind: 'serial', value: listOrUnregistered(values) };
    }
    if (detail.data?.lotId != null || !isShipmentTarget) return undefined;
    if (pickedLots.isPending) return { kind: 'lot', value: referenceT.loading };
    if (pickedLots.isError) return { kind: 'lot', value: referenceT.failed };
    return { kind: 'lot', value: listOrUnregistered(pickedLots.data) };
  })();

  const saveResult = (
    inspectionRequestId: number,
    uomId: number,
    inspectedAt: string,
    statusCode: 'DRAFT' | 'CONFIRMED',
  ): void => {
    if (writeTarget === null) return;

    setIsJustSaved(false);
    savingKind.current = statusCode;
    const isConfirm = statusCode === 'CONFIRMED';
    writeTargetRef.current = writeTarget;

    const lotJudgment = toLotJudgment(judgment);
    if (lotTargetId !== null) {
      if (lotJudgment === null) return;
      const defects = toDefectInputs(defectRows);
      lotSave.write({
        lotId: lotTargetId,
        overallJudgmentCode: lotJudgment,
        inspectedAt,
        ...(lotNeedsReason ? { reinspectionReasonCode: reinspectionReason } : {}),
        ...(needsChangeReason ? { judgmentChangeReason: changeReason.trim() } : {}),
        ...(judgment === REJECTED && rejectionReason.trim() !== ''
          ? { remarks: rejectionReason.trim() }
          : {}),
        ...(defects.length === 0 ? {} : { defects }),
        measurements: [
          ...toMeasurementInputs(itemRows, itemDrafts, inspectedAt),
          ...xrfMeasurementsOf(xrfParts, xrfDrafts, inspectedAt),
        ],
      });
      return;
    }

    save.write({
      inspectionRequestId,
      inspectedQty,
      acceptedQty: toSendableNumber(draft.accepted),
      rejectedQty: toSendableNumber(draft.rejected),
      heldQty: toSendableNumber(draft.held),
      uomId,
      overallJudgmentCode: judgment,
      inspectedAt,
      previousResultId,
      ...(isConfirm && needsChangeReason ? { judgmentChangeReason: changeReason.trim() } : {}),
      ...(judgment === REJECTED && rejectionReason.trim() !== ''
        ? { remarks: rejectionReason.trim() }
        : {}),
      ...(isConfirm ? { serials: toSerialInputs(activeSerialRows) } : {}),
      statusCode,
      measurements: [
        ...toMeasurementInputs(itemRows, itemDrafts, inspectedAt),
        ...xrfMeasurementsOf(xrfParts, xrfDrafts, inspectedAt),
      ],
      draftRound:
        editingDraft && round !== null
          ? { inspectionResultId: round.inspectionResultId, versionNo: round.versionNo }
          : null,
    });
  };

  const historyRevision = `${String(rounds.data?.length ?? 0)}:${JSON.stringify(round ?? null)}`;
  const historyCount = useInspectionHistory(selectedId, historyRevision).data?.events.length;
  const roundCount = rounds.data?.length ?? 0;
  const showsRoundHistory =
    (detail.data === undefined || !isShipmentOqc(detail.data)) &&
    (roundCount > 1 || (isReinspectingNow && roundCount > 0));
  const historyTabItems =
    selectedId === null || detail.data === undefined
      ? []
      : [
          {
            value: 'history',
            label: messages.inspectionHistory.heading,
            content: (
              <div className="oqc-inspection-tab-body">
                <div className="oqc-inspection-tab-head">
                  <h3>{t.detail.historyTitle}</h3>
                  {historyCount !== undefined && (
                    <span className="oqc-inspection-fold-chip">
                      {t.detail.historyCount(historyCount)}
                    </span>
                  )}
                </div>
                <InspectionHistoryPanel
                  hideSourceLot
                  key={`${String(selectedId)}-${String(roundCount)}`}
                  inspectionRequestId={selectedId}
                  judgmentLabelOf={(code) => labelOfCode(judgmentOptions, code)}
                  revision={historyRevision}
                />
              </div>
            ),
          },
          ...(detail.data.targetTypeCode === 'SHIPMENT_REQUEST'
            ? [
                {
                  value: 'serials',
                  label: t.serials.recordTab,
                  content: (
                    <div className="oqc-inspection-tab-body">
                      <div className="oqc-inspection-tab-head">
                        <h3>{t.serials.recordHeading}</h3>
                        {serialRecordCount !== undefined && (
                          <span className="oqc-inspection-fold-chip">
                            {t.serials.recordCount(serialRecordCount)}
                          </span>
                        )}
                      </div>
                      <SerialRecords inspectionRequestId={selectedId} />
                    </div>
                  ),
                },
              ]
            : []),
        ];
  const skippedShipment =
    detail.data !== undefined && isShipmentOqc(detail.data) && detail.data.statusCode === 'SKIPPED';

  const detailContent =
    selectedId === null ? null : detail.isError ? (
      <QueueLoadErrorBanner
        error={toApiError(detail.error)}
        onRetry={() => void detail.refetch()}
      />
    ) : detail.data === undefined ? (
      <p className="field-note">{t.detail.loading}</p>
    ) : isShipmentOqc(detail.data) ? (
      <ShipmentOqcDetail
        key={selectedId}
        inspectionRequestId={selectedId}
        itemParts={itemNames.partsOf(detail.data.itemId)}
        itemLabel={itemNames.labelOf(detail.data.itemId)}
        uomCode={uomCode}
      />
    ) : (
      <>
        <LeaveGuardProvider value={leaveFor}>
          <RequestDetailPane
            detail={detail.data}
            uomCode={uomCode}
            itemNames={itemNames}
            lotNumbers={lotNumbers}
            unitFact={unitFact}
          />
        </LeaveGuardProvider>
        <InspectionGuideNotice inspectionRequestId={detail.data.inspectionRequestId} />

        {rounds.isError ? (
          <QueueLoadErrorBanner
            error={toApiError(rounds.error)}
            onRetry={() => void rounds.refetch()}
          />
        ) : rounds.isPending ? (
          <p className="field-note">{t.result.loading}</p>
        ) : (
          <ResultFormPane
            key={selectedId}
            round={isReinspectingNow ? null : round}
            inspectionRequestNo={detail.data.inspectionRequestNo}
            inspectedQty={inspectedQty}
            uomCode={uomCode}
            hasLot={detail.data.lotId !== null}
            draft={shownDraft}
            isQuantityLocked={lotTargetId !== null}
            onChange={changeDraftAndJudge}
            judgmentOptions={judgmentOptions}
            judgment={judgment}
            onJudgmentChange={(code) => {
              setEdited(true);
              autoFilledJudgment.current = null;
              setJudgment(code);
            }}
            acceptanceNumber={acceptanceNumber}
            expectedJudgmentLabel={
              expectedJudgment === null
                ? null
                : (judgmentOptions.find((option) => option.value === expectedJudgment)?.label ??
                  expectedJudgment)
            }
            needsChangeReason={needsChangeReason}
            serialSection={
              detail.data.targetTypeCode === 'SHIPMENT_REQUEST' && !editingDraft ? (
                <SerialJudgments
                  inspectionRequestId={selectedId}
                  itemId={detail.data.itemId}
                  rows={serialRows}
                  onChange={setSerialRows}
                  serverError={save.fieldErrors.serials}
                  disabled={save.isSaving || isInputLocked}
                />
              ) : undefined
            }
            serialBlockedReason={serialBlockedReason(
              activeSerialRows,
              inspectedQty,
              draft.rejected,
            )}
            isInputLocked={isInputLocked}
            changeReason={changeReason}
            onChangeReasonChange={(reason) => {
              setEdited(true);
              setChangeReason(reason);
            }}
            rejectionReason={rejectionReason}
            onRejectionReasonChange={(reason) => {
              setEdited(true);
              setRejectionReason(reason);
            }}
            onSave={(inspectedAt) => {
              saveResult(selectedId, detail.data.uomId, inspectedAt, 'CONFIRMED');
            }}
            editsDraft
            onSaveDraft={
              lotTargetId !== null
                ? undefined
                : () => {
                    const at = draftAttemptAt.current ?? new Date().toISOString();
                    draftAttemptAt.current = at;
                    saveResult(selectedId, detail.data.uomId, at, DRAFT);
                  }
            }
            judgmentExtra={
              lotTargetId === null ? undefined : (
                <>
                  {lotNeedsReason && (
                    <LotReinspectionReason
                      lastJudgmentLabel={labelOfCode(
                        judgmentOptions,
                        round?.overallJudgmentCode ?? '',
                      )}
                      value={reinspectionReason}
                      onChange={(code) => {
                        setEdited(true);
                        setReinspectionReason(code);
                      }}
                      disabled={activeSave.isSaving}
                      error={lotSave.fieldErrors.reinspectionReasonCode}
                    />
                  )}
                  <DefectReasonRows
                    title={messages.popLotOqc.entry.defects}
                    choices={defectChoices}
                    rows={defectRows}
                    onChange={(next) => {
                      setEdited(true);
                      setDefectRows(next);
                    }}
                    disabled={activeSave.isSaving || isInputLocked}
                    uomCode={uomCode ?? undefined}
                  />
                </>
              )
            }
            judgmentRecord={
              lotTargetId === null || round === null ? undefined : (
                <>
                  <JudgmentReasonNote remarks={round.remarks} />
                  <LotDefectRecordView record={round.lotDefects} uomCode={uomCode ?? ''} />
                </>
              )
            }
            draftBlockedReason={activeSerialRows.length > 0 ? t.result.draftBlockedBySerials : null}
            itemsBlockedReason={
              lotNeedsReason && reinspectionReason === ''
                ? t.lotJudgment.reasonRequired
                : lotTargetId !== null && hasIncompleteDefectRow(defectRows)
                  ? messages.defectReason.incomplete
                  : planVersionId !== null && itemSpecs.isPending
                    ? t.result.loading
                    : hasPartialXrf(xrfParts, xrfDrafts)
                      ? t.result.confirmBlockedByXrf
                      : null
            }
            unjudgedItemCount={unjudgedItemCount}
            hasInputError={hasValueError(itemRows, itemDrafts) || hasInvalidXrf(xrfDrafts)}
            autoResultLabel={((): string | null => {
              const auto = isEditable ? autoJudgmentOf(draft, itemDrafts) : null;
              return auto === null ? null : labelOfCode(judgmentOptions, auto);
            })()}
            justSavedDraft={justSavedDraft}
            itemSection={
              planVersionId === null ? undefined : (
                <>
                  {(itemRows.length > 0 || xrfParts.length === 0) && (
                    <WebItemTable
                      inStep
                      rows={itemRows}
                      onPasteDrafts={changeItems}
                      drafts={itemDrafts}
                      onValueChange={(key, value) =>
                        changeItems({
                          ...itemDrafts,
                          [key]: withMeasuredValue(
                            itemRows.find((row) => row.key === key),
                            itemDrafts[key] ?? EMPTY_MEASUREMENT_DRAFT,
                            value,
                          ),
                        })
                      }
                      onJudgmentChange={(key, next) =>
                        changeItems({
                          ...itemDrafts,
                          [key]: withJudgment(
                            itemRows.find((row) => row.key === key),
                            itemDrafts[key] ?? EMPTY_MEASUREMENT_DRAFT,
                            next,
                          ),
                        })
                      }
                      judgmentOptions={itemJudgmentOptions}
                      uomCodeOf={(uomId) => uoms.codeOf(uomId ?? undefined)}
                      isLoading={itemSpecs.isLoading}
                      isLocked={!isEditable || activeSave.isSaving || isInputLocked}
                      footer={null}
                    />
                  )}
                  <XrfSection
                    parts={xrfParts}
                    form={xrfDrafts}
                    disabled={!isEditable || activeSave.isSaving || isInputLocked}
                    onChange={changeXrf}
                    reports={xrfReports}
                  />
                </>
              )
            }
            isSaving={activeSave.isSaving}
            isJustSaved={isJustSaved}
            fieldErrors={activeSave.fieldErrors}
            saveError={activeSave.error}
            onReload={() => void rounds.refetch()}
            isReinspecting={isReinspectingNow}
            reinspectBlockedReason={
              lotTargetId === null || detail.data.lotOqcBlockedCode === undefined
                ? null
                : lotBlockedText(detail.data.lotOqcBlockedCode)
            }
            onStartReinspection={() => {
              setIsJustSaved(false);
              setDraft(EMPTY_QUANTITY_DRAFT);
              setJudgment('');
              setChangeReason('');
              setRejectionReason('');
              setReinspectionReason('');
              setDefectRows([]);
              setIsReinspecting(true);
            }}
            onCancelReinspection={() => {
              setIsReinspecting(false);
              setDraft(draftOf(round));
              setJudgment(storedJudgment);
              setChangeReason('');
              setRejectionReason('');
              setReinspectionReason('');
              setDefectRows([]);
              setSerialDraft({ inspectionRequestId: null, rows: [] });
            }}
          />
        )}

        {lotTargetId !== null && <LotDispositions inspectionRequestId={selectedId} />}
      </>
    );

  const auxContent =
    selectedId === null || detail.isError || detail.data === undefined || skippedShipment ? null : (
      <div className="oqc-inspection-aux">
        {showsRoundHistory && (
          <details className="pane oqc-inspection-fold" open>
            <summary>{t.history.heading}</summary>
            <RoundHistory
              rounds={rounds.data ?? []}
              currentResultId={isReinspectingNow ? null : roundId}
              isReinspecting={isReinspectingNow}
              judgmentOptions={judgmentOptions}
            />
          </details>
        )}

        <section className="pane oqc-inspection-fold oqc-inspection-history-card">
          <Tabs
            key={selectedId}
            aria-label={messages.inspectionHistory.heading}
            items={historyTabItems}
          />
        </section>
      </div>
    );

  return (
    <>
      {hub === null && (
        <PageHeader
          title={selectedId === null ? t.title : t.detail.sectionTitle}
          breadcrumb={
            <Breadcrumb
              items={[
                { label: t.breadcrumbRoot },
                { label: t.title },
                ...(selectedId === null ? [] : [{ label: t.detail.sectionTitle }]),
              ]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}

      <section
        ref={aboveRef}
        className="pane oqc-inspection-panes oqc-inspection-search filter-field-surface"
      >
        {kindSelect}
        <SerialOpenByScan
          onOpen={openBySerial}
          onOpenByLot={openByLot}
          onFound={(scan) =>
            setScannedSerial({
              serialNo: scan.serialNo,
              inspectionRequestIds: scan.pickedRequests.map(
                (request) => request.inspectionRequestId,
              ),
            })
          }
        />
        <JudgmentFilter
          value={filters.overallJudgmentCode}
          onChange={(code) => applyFilters(withJudgmentFilter(filters, code))}
        />
        <div className="field-cell field-cell-unlabeled inspection-pending-only">
          <Checkbox checked={todayOnly} onChange={(event) => toggleToday(event.target.checked)}>
            {todayText.today}
          </Checkbox>
        </div>
        <div className="field-cell field-cell-unlabeled inspection-pending-only">
          <Checkbox
            checked={filters.pendingOnly}
            onChange={(event) =>
              applyFilters(withDraft(filters, { ...filters, pendingOnly: event.target.checked }))
            }
          >
            {t.filters.pendingOnly}
          </Checkbox>
        </div>
        <QueueDetailFilters filters={filters} onApply={applyFilters} />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section
          className="pane oqc-inspection-panes oqc-inspection-queue-pane"
          aria-label={t.queue.heading}
        >
          <PaneListHead
            title={t.queue.heading}
            collapse={{ ...listCollapse, count: queue.data?.page.total }}
            action={<ManualInspectionAdd inspectionTypeCode="OQC" onCreated={openRequest} />}
          />
          {queue.isError && (
            <QueueLoadErrorBanner
              error={toApiError(queue.error)}
              onRetry={() => void queue.refetch()}
            />
          )}

          <QueueListTable
            scrollX={layout.orientation === 'row'}
            rows={rows}
            itemNames={itemNames}
            uomCodeOf={(row) => uoms.codeOf(row.uomId)}
            serialOf={(row) =>
              scannedSerial?.inspectionRequestIds.includes(row.inspectionRequestId) === true
                ? scannedSerial.serialNo
                : null
            }
            selectedId={selectedId}
            onSelect={select}
            empty={emptyContent}
          />

          {queue.data !== undefined && (
            <PageNav
              meta={queue.data.page}
              buttonSize="md"
              disabled={activeSave.isSaving}
              onChangePage={goToPage}
              sizes={LIST_PAGE_SIZES}
              onChangeSize={(size) => setSearchParams(toPageSizeParams(searchParams, size))}
            />
          )}
        </section>

        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={{ ...listCollapse, count: queue.data?.page.total }}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={hubText.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        <section
          className="pane oqc-inspection-panes oqc-inspection-detail"
          aria-label={t.detail.paneLabel}
        >
          {selectedId === null ? (
            <EmptyState
              size="sm"
              icon={
                <span className="inspection-standard-empty-icon">
                  <Icon name="layers" size={20} />
                </span>
              }
              title={hubText.pickRequest}
              description={hubText.pickRequestHint}
            />
          ) : (
            <ManualDetailSwitch inspectionRequestId={selectedId} inspectionTypeCode="OQC">
              {detailContent}
              {auxContent}
            </ManualDetailSwitch>
          )}
        </section>
      </div>

      {leaveTo !== null && (
        <DiscardDialog
          onStay={() => setLeaveTo(null)}
          onLeave={() =>
            leaveTo.href === undefined ? go(leaveTo.to, leaveTo.apply) : void navigate(leaveTo.href)
          }
        />
      )}
    </>
  );
};

export const OqcInspectionScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const kind = readKind(searchParams);
  const kindSelect = (
    <OqcKindSelect value={kind} onChange={(next) => setSearchParams(withKind(next))} />
  );
  return kind === 'request' ? (
    <DispositionDecisionScreen requestOnly leading={kindSelect} />
  ) : (
    <OqcInspectionView kindSelect={kindSelect} />
  );
};
