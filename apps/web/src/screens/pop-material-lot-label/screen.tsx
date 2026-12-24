import type {
  MaterialLotPair,
  MaterialLotPurchaseOrder,
  MaterialLotPurchaseOrderLine,
  MaterialLotSummary,
  MaterialLotSupplier,
  MaterialLotTab,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import {
  MATERIAL_LOT_PAGE_MAX,
  TAB_ORDER,
  creatableRemainingOf,
  fetchMaterialLots,
  isLineAutoCreatable,
  isMaterialLotNoText,
  isMissingRoute,
  lineUnprintedOf,
  lookupMaterialLot,
  materialLotKeys,
  useMaterialLotPurchaseOrderLines,
  type LotsTarget,
} from '../../patterns/material-lot-precreate';
import { formatQty } from '../../patterns/package-qty';
import { usePopIdentity } from '../../patterns/pop-identity';
import { PopSelect } from '../../patterns/pop-select';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuButton,
  PuCount,
  PuEmpty,
  PuHelpButton,
  PuItemName,
  PuNote,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  puToast,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { ApiRequestError, toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { BatchDialog } from './batch-dialog';
import { BulkPrintDialog } from './bulk-print-dialog';
import { retryCommands, summarize } from './batch-view';
import { PRINT_FAILURE_REASON_CODE } from './codes';
import { IssueBar, IssueStatusNote, type BarState } from './issue-bar';
import { ISSUE_UNITS, rememberIssueUnit, storedIssueUnit, type IssueUnit } from './issue-unit';
import { LabelTable, isSelectableIn } from './label-table';
import { useBatchIssue, voidMaterialLots, type IssueCommand } from './mutations';
import { PoLineTable, PoList, isLineCheckable, shortDate } from './po-tables';
import { PreviewDialog } from './preview-dialog';
import { PrinterChip } from './printer-chip';
import { choosePrinter, rememberPrinterName, storedPrinterName } from './printer-choice';
import {
  useLotList,
  usePrinters,
  usePurchaseOrderList,
  useReissueReasons,
  useShellSelectsPrinter,
  useSupplierItemList,
  useSupplierList,
} from './queries';
import { ReasonPicker } from './reason-picker';
import { ReviseDialog } from './revise-dialog';
import { ItemTable, SupplierList, pairUnprintedOf } from './supplier-list';
import {
  hasFailedPrint,
  isUnprinted,
  isWaiting,
  pairKeyOf,
  toLabelLotFromRow,
  type LabelLot,
  type PairRef,
} from './types';
import { VoidDialog } from './void-dialog';
import './uniform.css';

const t = messages.popMaterialLotLabel;
const tp = t.precreate;
const tc = tp.threeCols;
const tpo = tp.po;

const LABEL_LOCKED_LOT_STATUS: readonly string[] = ['DEFECTIVE', 'SCRAPPED'];

interface ResultSnapshot {
  lots: LabelLot[];
  isReprint: boolean;
  fromLines: boolean;
}

type DialogState =
  | { kind: 'batch' }
  | { kind: 'bulk' }
  | { kind: 'revise'; lot: LabelLot }
  | { kind: 'void'; lots: LabelLot[] }
  | { kind: 'preview'; lots: LabelLot[]; reprint: boolean; fromLines?: boolean }
  | null;

interface PickedSupplier {
  supplierId: number;
  code: string;
  name: string;
}

type LeftView = 'PO' | 'SUPPLIER';

interface PickedPair {
  ref: PairRef;
  row: MaterialLotPair | null;
}

interface ScannedLot {
  lot: LabelLot;
  tab: MaterialLotTab;
}

const unitValue = (unit: IssueUnit): string => (unit === null ? 'all' : String(unit));

const pairRefOf = (pair: MaterialLotPair): PairRef => ({
  supplierId: pair.supplier.supplierId,
  supplierCode: pair.supplier.code,
  supplierName: pair.supplier.name,
  itemId: pair.item.itemId,
  itemCode: pair.item.code,
  itemName: pair.item.name,
  uomCode: pair.item.baseUomCode,
});

const keyOfRef = (ref: PairRef): string => pairKeyOf(ref.supplierId, ref.itemId);

export const PopMaterialLotLabelScreen = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const createNoteId = useId();
  const { workerNo, plantId = null } = usePopIdentity();
  const batch = useBatchIssue({ workerNo });
  const isIssuing = batch.isRunning;

  const [scanText, setScanText] = useState('');
  const [findQ, setFindQ] = useState('');
  const [pickedSupplier, setPickedSupplier] = useState<PickedSupplier | null>(null);
  const [picked, setPicked] = useState<PickedPair | null>(null);
  const [tab, setTab] = useState<MaterialLotTab>('UNPRINTED');
  const [scanned, setScanned] = useState<ScannedLot | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanFound, setScanFound] = useState<string | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [unit, setUnit] = useState<IssueUnit>(storedIssueUnit);
  const [snapshot, setSnapshot] = useState<ResultSnapshot | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [voidSaving, setVoidSaving] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);
  const [pickedPo, setPickedPo] = useState<MaterialLotPurchaseOrder | null>(null);
  const [checkedLines, setCheckedLines] = useState<ReadonlySet<number>>(new Set());
  const [collecting, setCollecting] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [poRouteMissing, setPoRouteMissing] = useState(false);
  const [openedLineId, setOpenedLineId] = useState<number | null>(null);
  const [leftView, setLeftView] = useState<LeftView>('PO');
  const isPoFlow = !poRouteMissing && leftView === 'PO';
  const known = useRef(new Map<number, LabelLot>());

  const scanInputRef = useRef<HTMLInputElement>(null);

  const suppliers = useSupplierList(
    plantId === null || isPoFlow ? null : { plantId, q: findQ.trim() },
  );
  const supplierRows = suppliers.data?.items ?? [];
  const supplierTotal = suppliers.data?.total ?? 0;

  const purchaseOrders = usePurchaseOrderList(
    plantId === null || !isPoFlow ? null : { plantId, q: findQ.trim() },
  );
  const poError = purchaseOrders.error;
  useEffect(() => {
    if (isMissingRoute(poError)) setPoRouteMissing(true);
  }, [poError]);
  const poRows = purchaseOrders.data?.items ?? [];
  const poTotal = purchaseOrders.data?.total ?? 0;

  const poLines = useMaterialLotPurchaseOrderLines(
    plantId === null || pickedPo === null || !isPoFlow
      ? null
      : { plantId, purchaseOrderId: pickedPo.purchaseOrderId },
  );
  const lineRows = poLines.data ?? [];
  const checkableLines = lineRows.filter(isLineCheckable);
  const checkedLineRows = checkableLines.filter((line) =>
    checkedLines.has(line.purchaseOrderLineId),
  );
  const checkedLineTotal = checkedLineRows.reduce((sum, line) => sum + lineUnprintedOf(line), 0);
  const openedLine =
    isPoFlow && picked !== null
      ? (lineRows.find((line) => line.purchaseOrderLineId === openedLineId) ?? null)
      : null;
  const scopedLine = openedLine !== null && isLineAutoCreatable(openedLine) ? openedLine : null;
  const issueByLine =
    isPoFlow && pickedPo !== null && (checkedLineRows.length > 0 || picked === null);

  const pairs = useSupplierItemList(
    plantId === null || pickedSupplier === null || isPoFlow
      ? null
      : { plantId, supplierId: pickedSupplier.supplierId, q: findQ.trim() },
  );
  const pairRows = pickedSupplier === null ? [] : (pairs.data?.items ?? []);
  const pairTotal = pickedSupplier === null ? 0 : (pairs.data?.total ?? 0);

  const target: LotsTarget | null =
    picked === null || plantId === null
      ? null
      : {
          plantId,
          supplierId: picked.ref.supplierId,
          itemId: picked.ref.itemId,
          ...(scopedLine === null ? {} : { purchaseOrderLineId: scopedLine.purchaseOrderLineId }),
        };
  const lots = useLotList(target, tab);
  const lotsData = lots.data;
  const generation = tab === 'UNPRINTED' ? (lotsData?.generation ?? null) : null;

  const reasons = useReissueReasons(true);
  const printers = usePrinters();
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [pickedPrinter, setPickedPrinter] = useState<string | null>(null);
  const [rememberedPrinter] = useState(storedPrinterName);
  const printerChoice = choosePrinter(
    printers.data ?? [],
    pickedPrinter,
    isPrinterSelectable ? rememberedPrinter : null,
  );
  const headPrinter = printerChoice.printer;
  const base = {
    printerName: headPrinter?.printerName ?? null,
    shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
    ...(plantId === null ? {} : { plantId }),
  };

  const pickedKey = picked === null ? null : keyOfRef(picked.ref);
  const pickedRow =
    picked === null
      ? null
      : (pairRows.find(
          (row) => pairKeyOf(row.supplier.supplierId, row.item.itemId) === pickedKey,
        ) ?? picked.row);

  const pageLots = useMemo(
    () =>
      picked === null || lotsData === undefined
        ? []
        : lotsData.items.map((row) => toLabelLotFromRow(row, picked.ref)),
    [lotsData, picked],
  );
  for (const each of pageLots) known.current.set(each.lotId, each);
  if (scanned !== null) known.current.set(scanned.lot.lotId, scanned.lot);

  const tableLots = useMemo(() => {
    if (scanned === null || scanned.tab !== tab) return pageLots;

    return [scanned.lot, ...pageLots.filter((each) => each.lotId !== scanned.lot.lotId)];
  }, [pageLots, scanned, tab]);

  const selected = [...checked].flatMap((lotId) => {
    const found = known.current.get(lotId);

    return found === undefined ? [] : [found];
  });
  const selectedWaiting = selected.filter(isWaiting);
  const selectedUnprinted = selectedWaiting.filter(isUnprinted);
  const isReprintTab = tab === 'PRINTED' || tab === 'RECEIVED';
  const blockedLot =
    tab === 'RECEIVED'
      ? selected.find((each) => LABEL_LOCKED_LOT_STATUS.includes(each.statusCode))
      : undefined;

  const isLocked = isIssuing;
  const isShowingResults = snapshot !== null;
  const isFrozen = isLocked || isShowingResults;

  const clearSelection = (): void => {
    setChecked(new Set());
  };

  const chooseSupplier = (row: MaterialLotSupplier): void => {
    const again = pickedSupplier?.supplierId === row.supplier.supplierId;
    setPickedSupplier(
      again
        ? null
        : { supplierId: row.supplier.supplierId, code: row.supplier.code, name: row.supplier.name },
    );
    setPickedPo(null);
    setCheckedLines(new Set());
    setCollectError(null);
    setPicked(null);
    setOpenedLineId(null);
    setTab('UNPRINTED');
    setScanned(null);
    setScanFound(null);
    setReasonCode(null);
    clearSelection();
  };

  const changeFind = (next: string): void => {
    setFindQ(next);
  };

  const chooseLeftView = (next: LeftView): void => {
    if (next === leftView) return;

    setLeftView(next);
    setPickedPo(null);
    setPickedSupplier(null);
    setCheckedLines(new Set());
    setCollectError(null);
    setPicked(null);
    setOpenedLineId(null);
    setTab('UNPRINTED');
    setScanned(null);
    setScanFound(null);
    setReasonCode(null);
    clearSelection();
  };

  const choosePo = (po: MaterialLotPurchaseOrder): void => {
    const again = pickedPo?.purchaseOrderId === po.purchaseOrderId;

    setPickedPo(again ? null : po);
    setPickedSupplier(
      again
        ? null
        : { supplierId: po.supplier.supplierId, code: po.supplier.code, name: po.supplier.name },
    );
    setCheckedLines(new Set());
    setCollectError(null);
    setPicked(null);
    setOpenedLineId(null);
    setTab('UNPRINTED');
    setScanned(null);
    setScanFound(null);
    setReasonCode(null);
    clearSelection();
  };

  const toggleLine = (purchaseOrderLineId: number): void => {
    clearSelection();
    setCheckedLines((previous) => {
      const next = new Set(previous);

      if (next.has(purchaseOrderLineId)) next.delete(purchaseOrderLineId);
      else next.add(purchaseOrderLineId);

      return next;
    });
  };

  const selectAllLines = (): void => {
    clearSelection();
    setCheckedLines(new Set(checkableLines.map((line) => line.purchaseOrderLineId)));
  };

  const lineRefOf = (line: MaterialLotPurchaseOrderLine): PairRef | null =>
    pickedPo === null
      ? null
      : {
          supplierId: pickedPo.supplier.supplierId,
          supplierCode: pickedPo.supplier.code,
          supplierName: pickedPo.supplier.name,
          itemId: line.item.itemId,
          itemCode: line.item.code,
          itemName: line.item.name,
          uomCode: line.item.baseUomCode,
        };

  const openLine = (line: MaterialLotPurchaseOrderLine): void => {
    const ref = lineRefOf(line);

    if (ref === null) return;
    const again = openedLineId === line.purchaseOrderLineId && picked !== null;

    setPicked(again ? null : { ref, row: null });
    setOpenedLineId(again ? null : line.purchaseOrderLineId);
    setTab('UNPRINTED');
    setScanned(null);
    setScanFound(null);
    setReasonCode(null);
    clearSelection();
  };

  const choosePair = (next: PickedPair): void => {
    setPicked(pickedKey === keyOfRef(next.ref) ? null : next);
    setTab('UNPRINTED');
    setScanned(null);
    setScanFound(null);
    setReasonCode(null);
    clearSelection();
  };

  const chooseTab = (next: MaterialLotTab): void => {
    if (next === tab) return;
    setTab(next);
    setReasonCode(null);
    setScanned(null);
    setScanFound(null);
    clearSelection();
  };

  const toggle = (lotId: number): void => {
    setCheckedLines(new Set());
    setChecked((previous) => {
      const next = new Set(previous);

      if (next.has(lotId)) next.delete(lotId);
      else next.add(lotId);

      return next;
    });
  };

  const chooseUnit = (next: IssueUnit): void => {
    setUnit(next);
    rememberIssueUnit(next);
  };

  const refreshLots = (): void => {
    void queryClient.invalidateQueries({ queryKey: materialLotKeys.all });
  };

  const [selectTick, setSelectTick] = useState(0);
  useEffect(() => {
    if (selectTick > 0) scanInputRef.current?.select();
  }, [selectTick]);
  const selectScanText = (): void => {
    setSelectTick((tick) => tick + 1);
  };

  const submitScan = async (value: string): Promise<void> => {
    const text = value.trim();

    setScanError(null);
    setScanFound(null);

    if (!isMaterialLotNoText(text)) {
      changeFind(text);
      selectScanText();

      return;
    }

    if (plantId === null) return;

    try {
      const found = await lookupMaterialLot(client, plantId, text);

      setScanText(text);
      selectScanText();

      if (found === null) {
        setScanError(tp.lookup.notFound);

        return;
      }

      const ref: PairRef = {
        supplierId: found.supplier.supplierId,
        supplierCode: found.supplier.code,
        supplierName: found.supplier.name,
        itemId: found.item.itemId,
        itemCode: found.item.code,
        itemName: found.item.name,
        uomCode: found.item.baseUomCode,
      };
      const lot = toLabelLotFromRow(found.lot, ref);
      const row =
        pairRows.find(
          (each) => each.supplier.supplierId === ref.supplierId && each.item.itemId === ref.itemId,
        ) ?? null;

      if (findQ !== '') changeFind('');
      setPickedSupplier({
        supplierId: ref.supplierId,
        code: ref.supplierCode,
        name: ref.supplierName,
      });
      const keepPo = pickedPo?.supplier.supplierId === ref.supplierId;
      const lotLineId = found.lot.purchaseOrderLine?.purchaseOrderLineId ?? null;
      if (!keepPo) setPickedPo(null);
      setCheckedLines(new Set());
      setOpenedLineId(
        keepPo &&
          lotLineId !== null &&
          lineRows.some((line) => line.purchaseOrderLineId === lotLineId)
          ? lotLineId
          : null,
      );
      setPicked({ ref, row });
      setTab(found.tab);
      setReasonCode(null);
      setScanned({ lot, tab: found.tab });
      known.current.set(lot.lotId, lot);

      if (found.tab === 'VOIDED') {
        setChecked(new Set());
        setScanError(tp.lookup.voided);

        return;
      }

      setChecked(new Set([lot.lotId]));
      setScanFound(tp.lookup.found(tp.tabs[found.tab]));
    } catch {
      setScanError(tp.lookup.failed);
    }
  };

  const reasonName =
    reasonCode === null
      ? null
      : (reasons.data?.find((reason) => reason.code === reasonCode)?.name ?? null);

  const startPrint = (
    printLots: readonly LabelLot[],
    reprint: boolean,
    fromLines: boolean,
  ): void => {
    if (workerNo === null || printLots.length === 0) return;

    const commands: IssueCommand[] = printLots.map((each) =>
      reprint
        ? { ...base, lot: each, reissueReasonCode: reasonCode }
        : hasFailedPrint(each)
          ? { ...base, lot: each, reissueReasonCode: PRINT_FAILURE_REASON_CODE }
          : { ...base, lot: each, reissueReasonCode: null, verifyUnissued: true },
    );

    setDialog(null);
    const shown = new Set(tableLots.map((each) => each.lotId));
    setSnapshot({
      lots: fromLines
        ? [...printLots]
        : [...tableLots, ...printLots.filter((each) => !shown.has(each.lotId))],
      isReprint: reprint,
      fromLines,
    });
    batch.reset();
    batch.run(commands, reprint ? null : unit);
    clearSelection();
    setCheckedLines(new Set());
  };

  const printFailureCode =
    reasons.data?.some((reason) => reason.code === PRINT_FAILURE_REASON_CODE) === true
      ? PRINT_FAILURE_REASON_CODE
      : null;
  const summary = summarize(batch);
  const retry = retryCommands(
    summary.retryable,
    new Map((snapshot?.lots ?? []).map((each) => [each.lotId, each] as const)),
    batch.results,
    base,
    printFailureCode,
  );

  const confirmResults = (): void => {
    batch.reset();
    setSnapshot(null);
  };

  const pairName = picked === null ? null : `${picked.ref.itemCode} ${picked.ref.itemName}`;
  const runningName =
    snapshot?.fromLines === true && pickedPo !== null ? pickedPo.purchaseOrderNo : pairName;

  const barState: BarState = isIssuing
    ? {
        kind: 'running',
        supplierName: snapshot?.isReprint === true ? null : runningName,
        done: batch.results.size + batch.skipped.size,
        total: batch.order.length,
        isStopping: batch.isStopping,
      }
    : snapshot !== null
      ? batch.remaining > 0
        ? {
            kind: 'paused',
            done: batch.results.size + batch.skipped.size,
            total: batch.order.length,
            remaining: batch.remaining,
            next: batch.nextCount,
          }
        : {
            kind: 'done',
            isReprint: snapshot.isReprint,
            printed: summary.printed,
            unfinished: summary.unfinished.length,
            headline: summary.headline,
            retryCount: retry.commands.length,
            needsReasonCount: retry.needsReason.length,
          }
      : issueByLine
        ? {
            kind: 'pending',
            count: 0,
            unprinted: checkedLineTotal,
            unit,
            lines: checkedLineRows.length,
            isBlocked: workerNo === null || plantId === null || collecting,
          }
        : isReprintTab
          ? {
              kind: 'reprint',
              count: selected.length,
              reasonName,
              blockedReason:
                blockedLot === undefined
                  ? null
                  : t.reprint.lotBlocked(
                      t.reprint.lotStatus[blockedLot.statusCode] ?? blockedLot.statusCode,
                    ),
              isBlocked: workerNo === null,
              ...(tab === 'PRINTED' ? { voidCount: selectedWaiting.length } : {}),
            }
          : {
              kind: 'pending',
              count: tab === 'VOIDED' ? 0 : selectedWaiting.length,
              unprinted: tab === 'VOIDED' ? 0 : selectedUnprinted.length,
              unit,
              isBlocked: workerNo === null || plantId === null,
            };

  const allPrinted = summary.total > 0 && summary.printed === summary.total;
  const doneMessage =
    barState.kind === 'done' && barState.unfinished === 0 && allPrinted
      ? barState.isReprint
        ? t.bar.reprinted(barState.printed)
        : t.bar.done(barState.printed)
      : null;
  const resetBatch = batch.reset;
  useEffect(() => {
    if (doneMessage === null) return;

    puToast(doneMessage);
    resetBatch();
    setSnapshot(null);
  }, [doneMessage, resetBatch]);

  const onCreated = (created: MaterialLotSummary[]): void => {
    setDialog(null);
    if (picked !== null) {
      for (const each of created) {
        known.current.set(each.lotId, {
          lotId: each.lotId,
          lotNo: each.lotNo,
          supplierId: picked.ref.supplierId,
          supplierCode: picked.ref.supplierCode,
          supplierName: picked.ref.supplierName,
          itemId: picked.ref.itemId,
          itemCode: picked.ref.itemCode,
          itemName: picked.ref.itemName,
          uomCode: picked.ref.uomCode,
          lotQty: each.lotQty,
          labelQty: each.labelQty,
          labelQtyChanged: each.labelQtyChanged,
          package: each.package,
          supplierLotNo: each.supplierLotNo,
          lifecycleStatusCode: each.lifecycleStatusCode,
          statusCode: each.statusCode,
          inboundLotNo: each.inboundLotNo,
          lastIssue: each.lastLabelIssue,
          createdAt: each.createdAt,
          creationModeCode: 'MANUAL',
          purchaseOrderLine: null,
        });
      }
    }
    refreshLots();
    setTab('UNPRINTED');
    setCheckedLines(new Set());
    setChecked(new Set(created.map((each) => each.lotId)));
    puToast(t.batch.created(created.length));
  };

  const confirmVoid = async (voidLots: readonly LabelLot[]): Promise<void> => {
    if (workerNo === null || voidSaving) return;

    setVoidSaving(true);
    setVoidError(null);
    try {
      const result = await voidMaterialLots(
        client,
        voidLots.map((each) => each.lotId),
        workerNo,
      );
      const voided = result.items.filter((item) => item.voided).length;
      const failed = result.items.length - voided;

      setDialog(null);
      clearSelection();
      setScanned(null);
      refreshLots();
      puToast(
        failed === 0 ? t.voidDialog.done(voided) : t.voidDialog.partial(voided, failed),
        failed === 0 ? 'ok' : 'warn',
      );
    } catch (cause) {
      setVoidError(serverReasonOf(toApiError(cause)) ?? t.voidDialog.failed);
    } finally {
      setVoidSaving(false);
    }
  };

  const bulkMax =
    tab === 'UNPRINTED' && lotsData !== undefined
      ? lotsData.total
      : scopedLine !== null
        ? lineUnprintedOf(scopedLine)
        : pickedRow === null
          ? 0
          : pickedRow.unprintedCount + pickedRow.creatableCount;
  const bulkNotYet =
    tab === 'UNPRINTED' && lotsData !== undefined
      ? creatableRemainingOf(generation)
      : scopedLine !== null
        ? scopedLine.creatableCount
        : (pickedRow?.creatableCount ?? 0);

  const collectBulk = async (count: number): Promise<void> => {
    if (target === null || picked === null) return;

    const size = Math.min(count, MATERIAL_LOT_PAGE_MAX);
    const pages = Math.ceil(count / size);
    const collected: LabelLot[] = [];

    for (let pageNo = 1; pageNo <= pages && collected.length < count; pageNo += 1) {
      const page = await fetchMaterialLots(client, target, 'UNPRINTED', pageNo, size);

      for (const row of page.items) collected.push(toLabelLotFromRow(row, picked.ref));
      if (page.items.length < size) break;
    }

    const printLots = collected.slice(0, count).filter(isUnprinted);

    for (const each of printLots) known.current.set(each.lotId, each);
    refreshLots();
    setDialog(printLots.length === 0 ? null : { kind: 'preview', lots: printLots, reprint: false });
  };

  const collectLines = async (): Promise<void> => {
    if (plantId === null || pickedPo === null || checkedLineRows.length === 0) return;

    setCollecting(true);
    setCollectError(null);
    try {
      const collected: LabelLot[] = [];

      for (const line of checkedLineRows) {
        const ref = lineRefOf(line);
        const want = lineUnprintedOf(line);

        if (ref === null || want === 0) continue;

        const lineTarget: LotsTarget = {
          plantId,
          supplierId: pickedPo.supplier.supplierId,
          itemId: line.item.itemId,
          purchaseOrderLineId: line.purchaseOrderLineId,
        };
        const size = Math.min(want, MATERIAL_LOT_PAGE_MAX);
        const pages = Math.ceil(want / size);

        for (let pageNo = 1; pageNo <= pages; pageNo += 1) {
          const page = await fetchMaterialLots(client, lineTarget, 'UNPRINTED', pageNo, size);

          for (const row of page.items) collected.push(toLabelLotFromRow(row, ref));
          if (page.items.length < size) break;
        }
      }

      const printLots = collected.filter((each) => isWaiting(each) && isUnprinted(each));

      for (const each of printLots) known.current.set(each.lotId, each);
      refreshLots();
      setDialog(
        printLots.length === 0
          ? null
          : { kind: 'preview', lots: printLots, reprint: false, fromLines: true },
      );
    } catch {
      refreshLots();
      setCollectError(tpo.collectFailed);
    } finally {
      setCollecting(false);
    }
  };

  const statusNote = <IssueStatusNote state={barState} />;
  const hasStatusNote =
    barState.kind === 'running' || barState.kind === 'paused' || barState.kind === 'done';
  const printedPicked = selectedWaiting.length - selectedUnprinted.length;

  const listProblem = (query: { isError: boolean; refetch: () => unknown }) =>
    query.isError ? (
      <PuNote
        tone="bad"
        action={
          <PuButton
            size="sm"
            onClick={() => {
              void query.refetch();
            }}
          >
            {t.work.retry}
          </PuButton>
        }
      >
        {t.work.loadFailed}
      </PuNote>
    ) : null;

  const findSummary =
    findQ !== '' && scanError === null && scanFound === null
      ? isPoFlow
        ? tpo.findResult(findQ, poTotal)
        : tp.findResult(findQ, supplierTotal)
      : null;
  const leftViewTabs = poRouteMissing ? undefined : (
    <PuSeg
      label={tpo.viewLabel}
      value={leftView}
      options={[
        { value: 'PO', label: tpo.title, disabled: isFrozen || collecting },
        { value: 'SUPPLIER', label: tc.suppliers, disabled: isFrozen || collecting },
      ]}
      onChange={chooseLeftView}
    />
  );

  const findBar = (
    <div className="mll-findbar">
      {leftViewTabs}
      <PuScanField
        bare
        className="mll-find-field"
        label={tp.scanLabel}
        value={scanText}
        inputRef={scanInputRef}
        disabled={isFrozen || plantId === null}
        error={scanError}
        manual={{ label: tp.scanManual, search: true }}
        onChange={(value) => {
          setScanText(value);
          setScanError(null);
          setScanFound(null);
          if (value.trim() === '' && findQ !== '') changeFind('');
        }}
        onSubmit={(value) => {
          void submitScan(value);
        }}
      >
        {scanFound !== null ? (
          <PuNote tone="ok" live>
            {scanFound}
            {isReprintTab ? ` ${tp.lookup.foundReprint}` : null}
          </PuNote>
        ) : findSummary !== null ? (
          <PuNote live>{findSummary}</PuNote>
        ) : null}
      </PuScanField>
    </div>
  );

  const emptyMid = <div className="mll-waiting" aria-busy="true" />;

  const supplierSection = (
    <PuSection className="mll-left" title={tc.suppliers} meta={<span>{tpo.sortHint}</span>}>
      {plantId === null ? (
        <PuEmpty icon="info" title={t.work.noPlant} />
      ) : suppliers.isError ? (
        listProblem(suppliers)
      ) : suppliers.isPending ? (
        emptyMid
      ) : supplierRows.length === 0 ? (
        <PuEmpty icon="search" title={findQ === '' ? tc.emptySuppliers : tc.noMatchSuppliers} />
      ) : (
        <PuScrollList
          key={`supplier|${findQ}`}
          label={tc.suppliers}
          revealKey={pickedSupplier?.supplierId ?? null}
          total={supplierTotal}
          onNearEnd={() => {
            if (suppliers.hasNextPage && !suppliers.isFetching) void suppliers.fetchNextPage();
          }}
        >
          <SupplierList
            suppliers={supplierRows}
            selectedId={pickedSupplier?.supplierId ?? null}
            isLocked={isFrozen}
            onSelect={chooseSupplier}
          />
        </PuScrollList>
      )}
    </PuSection>
  );

  const itemSection = (
    <PuSection
      className="mll-mid"
      title={pickedSupplier === null ? tc.items : tc.itemsOf(pickedSupplier.name)}
    >
      {pickedSupplier === null ? (
        <PuEmpty icon="box" title={tc.pickSupplier} />
      ) : pairs.isError ? (
        listProblem(pairs)
      ) : pairs.isPending ? (
        emptyMid
      ) : pairRows.length === 0 ? (
        <PuEmpty icon="search" title={tc.emptyItems} />
      ) : (
        <PuScrollList
          className="table"
          key={`${String(pickedSupplier.supplierId)}|${findQ}`}
          label={tc.items}
          revealKey={picked?.ref.itemId ?? null}
          total={pairTotal}
          onNearEnd={() => {
            if (pairs.hasNextPage && !pairs.isFetching) void pairs.fetchNextPage();
          }}
        >
          <ItemTable
            pairs={pairRows}
            selectedKey={pickedKey}
            isLocked={isFrozen}
            onSelect={(row) => {
              choosePair({ ref: pairRefOf(row), row });
            }}
          />
        </PuScrollList>
      )}
    </PuSection>
  );

  const poSection = (
    <PuSection className="mll-left" title={tpo.listTitle} meta={<span>{tpo.sortHint}</span>}>
      {plantId === null ? (
        <PuEmpty icon="info" title={t.work.noPlant} />
      ) : purchaseOrders.isError ? (
        isMissingRoute(purchaseOrders.error) ? null : (
          listProblem(purchaseOrders)
        )
      ) : purchaseOrders.isPending ? (
        emptyMid
      ) : poRows.length === 0 ? (
        <PuEmpty icon="search" title={findQ === '' ? tpo.empty : tpo.noMatch} hint={tpo.noPoHint}>
          <PuButton
            size="sm"
            disabled={isFrozen}
            onClick={() => {
              chooseLeftView('SUPPLIER');
            }}
          >
            {tpo.toSuppliers}
          </PuButton>
        </PuEmpty>
      ) : (
        <PuScrollList
          key={`po|${findQ}`}
          label={tpo.title}
          revealKey={pickedPo?.purchaseOrderId ?? null}
          total={poTotal}
          onNearEnd={() => {
            if (purchaseOrders.hasNextPage && !purchaseOrders.isFetching)
              void purchaseOrders.fetchNextPage();
          }}
        >
          <PoList
            orders={poRows}
            selectedId={pickedPo?.purchaseOrderId ?? null}
            isLocked={isFrozen || collecting}
            onSelect={choosePo}
          />
        </PuScrollList>
      )}
    </PuSection>
  );

  const unitPicker = (
    <>
      <span className="pu-label" id={`${createNoteId}-unit`}>
        {t.bar.unit.label}
      </span>
      <PopSelect
        className="mll-unit-select"
        aria-labelledby={`${createNoteId}-unit`}
        value={unitValue(unit)}
        disabled={isFrozen}
        options={ISSUE_UNITS.map((each) => ({
          value: unitValue(each),
          label: each === null ? t.bar.unit.all : t.bar.unit.each(each),
        }))}
        onChange={(value) => {
          chooseUnit(value === 'all' ? null : Number(value));
        }}
      />
    </>
  );

  const lineSection = (
    <PuSection
      className="mll-mid mll-lines"
      labelId={`${createNoteId}-po`}
      title={pickedPo === null ? tpo.lines : tpo.linesTitle(pickedPo.purchaseOrderNo)}
      meta={
        pickedPo === null ? undefined : (
          <PuButton
            size="sm"
            disabled={isFrozen || collecting || checkableLines.length === 0}
            onClick={() => {
              if (checkedLineRows.length > 0) setCheckedLines(new Set());
              else selectAllLines();
            }}
          >
            {checkedLineRows.length > 0 ? t.bar.clear : tpo.selectAll}
          </PuButton>
        )
      }
    >
      {pickedPo === null ? (
        <PuEmpty icon="box" title={tpo.pickPo} />
      ) : (
        <>
          {collectError === null ? null : <PuNote tone="bad">{collectError}</PuNote>}
          {hasStatusNote || unit === null || checkedLineTotal <= unit ? null : (
            <PuNote>{t.bar.unitNote(unit)}</PuNote>
          )}
          {poLines.isError ? (
            listProblem(poLines)
          ) : poLines.isPending ? (
            emptyMid
          ) : lineRows.length === 0 ? (
            <PuEmpty icon="box" title={tpo.emptyLines} />
          ) : (
            <PuScrollList
              className="table"
              key={pickedPo.purchaseOrderId}
              label={tpo.linesTitle(pickedPo.purchaseOrderNo)}
              revealKey={picked === null ? null : openedLineId}
            >
              <PoLineTable
                lines={lineRows}
                checked={checkedLines}
                openedId={picked === null ? null : openedLineId}
                isLocked={isFrozen || collecting}
                onToggle={toggleLine}
                onOpen={openLine}
                label={tpo.linesTitle(pickedPo.purchaseOrderNo)}
              />
            </PuScrollList>
          )}
          {collecting ? (
            <div className="mll-loading" role="status">
              <b>{tpo.collecting}</b>
              <span>{tp.loadingHint}</span>
            </div>
          ) : null}
        </>
      )}
    </PuSection>
  );

  const unprintedCount =
    tab === 'UNPRINTED' && lotsData !== undefined
      ? lotsData.total
      : scopedLine !== null
        ? lineUnprintedOf(scopedLine)
        : pickedRow === null
          ? null
          : pairUnprintedOf(pickedRow);

  const tabs = (
    <div className="mll-tabs">
      <PuSeg
        label={tp.tabsLabel}
        value={tab}
        options={TAB_ORDER.map((each) => ({
          value: each,
          disabled: isFrozen,
          label:
            each === 'UNPRINTED' && unprintedCount !== null ? (
              <>
                {tp.tabs[each]}
                <PuCount>{unprintedCount}</PuCount>
              </>
            ) : (
              tp.tabs[each]
            ),
        }))}
        onChange={chooseTab}
      />
    </div>
  );

  const lotsConflict = lots.error instanceof ApiRequestError && lots.error.httpStatus === 409;

  const renderGenerationNotice = () => {
    if (tab !== 'UNPRINTED' || generation === null) return null;

    if (
      (generation.status === 'NO_DEFAULT' || generation.status === 'NO_CONVERSION') &&
      tableLots.length > 0 &&
      (scopedLine === null || tableLots.length === 1)
    ) {
      return (
        <PuNote tone="warn">
          <b>{tp.notes.wholeLot[generation.status]}</b> {tp.notes.divideHint}
        </PuNote>
      );
    }

    return null;
  };

  const renderEmpty = () => {
    if (tab === 'UNPRINTED' && generation !== null && scopedLine === null) {
      if (generation.status === 'NO_OPEN_PO') {
        return (
          <PuEmpty icon="info" title={tp.notes.NO_OPEN_PO} hint={tp.notes.noOpenPoHint}>
            <span className="mll-dim">{tp.notes.manualHint}</span>
          </PuEmpty>
        );
      }
      if (generation.status === 'NO_CONVERSION') {
        return (
          <PuEmpty icon="info" title={tp.notes.NO_CONVERSION} hint={tp.notes.noConversionHint}>
            <span className="mll-dim">{tp.notes.manualHint}</span>
          </PuEmpty>
        );
      }
      if (generation.status === 'NO_DEFAULT') return null;
    }

    return <PuEmpty icon="box" title={tp.empty[tab]} />;
  };

  const remaining = creatableRemainingOf(generation);
  const lotTotal = lotsData?.total ?? 0;
  const tableShown = snapshot?.lots ?? tableLots;
  const pageSelectable = tableLots.filter((each) => isSelectableIn(tab, each));
  const selectPageLots = (): void => {
    setCheckedLines(new Set());
    setChecked(new Set(pageSelectable.map((each) => each.lotId)));
  };
  const isLoadingLots =
    target !== null &&
    (lots.isPending || (lots.isFetching && !lots.isFetchingNextPage)) &&
    !isShowingResults;

  const fact = (label: string, value: string) => (
    <span className="mll-fact">
      <small>{label}</small>
      <b>{value}</b>
    </span>
  );

  const inspectionText = (isRequired: boolean): string =>
    isRequired ? tc.iqcRequired : tc.iqcNone;

  const facts =
    openedLine !== null ? (
      <>
        {fact(tpo.lineColumns.ordered, `${formatQty(openedLine.orderedQty)} ${openedLine.uomCode}`)}
        {fact(
          tpo.lineColumns.remaining,
          `${formatQty(openedLine.remainingQty)} ${openedLine.uomCode}`,
        )}
        {fact(tpo.lineColumns.iqc, inspectionText(openedLine.inspectionRequired))}
      </>
    ) : (
      <>
        {picked === null || !isPoFlow
          ? null
          : fact(t.work.fields.supplier, picked.ref.supplierName)}
        {pickedRow === null
          ? null
          : fact(tpo.lineColumns.iqc, inspectionText(pickedRow.inspectionRequired))}
      </>
    );

  const lotActions =
    tab !== 'UNPRINTED' ? null : (
      <span className="mll-lot-actions">
        {scopedLine === null ? (
          <PuButton
            size="sm"
            icon="plus"
            disabled={isLocked || isShowingResults || workerNo === null}
            aria-describedby={workerNo === null ? createNoteId : undefined}
            onClick={() => {
              setDialog({ kind: 'batch' });
            }}
          >
            {t.work.create}
          </PuButton>
        ) : null}
        <PuButton
          size="sm"
          disabled={isFrozen || (checked.size === 0 && pageSelectable.length === 0)}
          onClick={() => {
            if (checked.size > 0) clearSelection();
            else selectPageLots();
          }}
        >
          {checked.size > 0
            ? t.bar.clear
            : lots.hasNextPage
              ? t.bar.selectLoaded(pageSelectable.length)
              : t.bar.selectAll}
        </PuButton>
      </span>
    );

  const lead = ((): string | undefined => {
    if (workerNo === null) return t.bar.lead.worker;
    if (issueByLine)
      return checkedLineRows.length === 0
        ? t.bar.lead.pickLine
        : t.bar.lead.lines(checkedLineRows.length, checkedLineTotal);
    if (picked === null) return isPoFlow ? t.bar.lead.pickPo : t.bar.lead.pickSupplier;
    if (tab === 'VOIDED') return undefined;
    if (selected.length === 0) return isReprintTab ? t.bar.lead.pickReprint : t.bar.lead.pickLot;
    if (isReprintTab && reasonCode === null) return t.bar.lead.reason;

    return t.bar.lead.lots(picked.ref.itemName, selected.length);
  })();

  const lineResultSection =
    snapshot?.fromLines === true ? (
      <PuSection
        className="mll-right"
        labelId={`${createNoteId}-result`}
        title={pickedPo === null ? tpo.lines : tpo.resultTitle(pickedPo.purchaseOrderNo)}
        meta={<b>{t.work.resultSummary(summary.printed, summary.unfinished.length)}</b>}
      >
        {hasStatusNote ? statusNote : null}
        <PuScrollList className="table" label={t.table.columns.result}>
          <LabelTable
            tab="UNPRINTED"
            lots={snapshot.lots}
            checked={checked}
            onToggle={toggle}
            isLocked={isLocked}
            showResults
            batch={batch}
            label={pickedPo === null ? tpo.lines : tpo.resultTitle(pickedPo.purchaseOrderNo)}
          />
        </PuScrollList>
      </PuSection>
    ) : null;

  const pairSection =
    lineResultSection ??
    (picked === null ? (
      <PuSection className="mll-right" label={tc.items}>
        <PuEmpty icon="list" title={tc.pickItem} />
      </PuSection>
    ) : (
      <PuSection
        className="mll-right"
        labelId={`${createNoteId}-pair`}
        title={<PuItemName code={picked.ref.itemCode} name={picked.ref.itemName} />}
        meta={
          isShowingResults ? (
            <b>{t.work.resultSummary(summary.printed, summary.unfinished.length)}</b>
          ) : (
            <>
              <PuHelpButton title={t.work.help}>
                <div className="mll-help">
                  <p>{t.work.helpIntro}</p>
                  <ul>
                    {t.work.helpItems.map((item) => (
                      <li key={item.term}>
                        <b>{item.term}</b> {item.text}
                      </li>
                    ))}
                  </ul>
                </div>
              </PuHelpButton>
              {workerNo === null ? (
                <span id={createNoteId} hidden>
                  {messages.popChrome.workerMissing}
                </span>
              ) : null}
              <PuButton
                size="sm"
                icon="print"
                disabled={isLocked || workerNo === null || plantId === null || bulkMax === 0}
                aria-describedby={workerNo === null ? createNoteId : undefined}
                onClick={() => {
                  setDialog({ kind: 'bulk' });
                }}
              >
                {tp.bulk.action}
              </PuButton>
            </>
          )
        }
      >
        <div className="mll-facts">
          {facts}
          {lotActions}
        </div>
        {tabs}
        {hasStatusNote ? statusNote : null}
        {(isReprintTab && selected.length === 0) || tab === 'VOIDED' ? (
          <div className="mll-tab-note">
            <PuNote>{tp.tabNotes[tab]}</PuNote>
          </div>
        ) : null}
        {lotsConflict ? (
          <PuNote
            tone="bad"
            action={
              <PuButton size="sm" onClick={refreshLots}>
                {t.work.retry}
              </PuButton>
            }
          >
            {tp.notes.conflict}
          </PuNote>
        ) : lots.isError ? (
          <PuNote
            tone="bad"
            action={
              <PuButton size="sm" onClick={refreshLots}>
                {t.work.retry}
              </PuButton>
            }
          >
            {t.work.loadFailed}
          </PuNote>
        ) : null}
        {renderGenerationNotice()}
        {hasStatusNote ? null : printedPicked > 0 && tab === 'UNPRINTED' ? (
          <PuNote tone="warn">{t.bar.printedNote(printedPicked)}</PuNote>
        ) : tab === 'UNPRINTED' && unit !== null && selectedUnprinted.length > unit ? (
          <PuNote>{t.bar.unitNote(unit)}</PuNote>
        ) : null}
        {tableShown.length === 0 && !isLoadingLots && !lots.isError ? (
          renderEmpty()
        ) : (
          <PuScrollList
            className="table"
            key={`${pickedKey ?? ''}|${String(scopedLine?.purchaseOrderLineId ?? '')}|${tab}|${String(isShowingResults)}`}
            label={tp.tabs[tab]}
            total={isShowingResults ? tableShown.length : Math.max(lotTotal, tableShown.length)}
            aside={
              tab === 'UNPRINTED' && remaining > 0 ? (
                <span className="mll-sub">{tp.notCreatedYet(remaining)}</span>
              ) : undefined
            }
            onNearEnd={() => {
              if (!isShowingResults && lots.hasNextPage && !lots.isFetching)
                void lots.fetchNextPage();
            }}
          >
            <LabelTable
              tab={tab}
              lots={tableShown}
              checked={checked}
              onToggle={toggle}
              isLocked={isLocked}
              showResults={isShowingResults}
              batch={batch}
              label={tp.tabs[tab]}
              scannedLotId={scanned?.tab === tab ? scanned.lot.lotId : null}
              defaultLotQty={pickedRow?.lotDefaults?.lotQty ?? null}
              hasMoreAfter={lots.hasNextPage}
              rowAction={
                tab === 'UNPRINTED'
                  ? (each) =>
                      isWaiting(each) && each.lastIssue === null ? (
                        <PuButton
                          size="sm"
                          disabled={isLocked || workerNo === null}
                          onClick={(event) => {
                            event.stopPropagation();
                            setDialog({ kind: 'revise', lot: each });
                          }}
                        >
                          {tp.revise.action}
                        </PuButton>
                      ) : null
                  : undefined
              }
            />
          </PuScrollList>
        )}
        {isReprintTab && !isShowingResults && selected.length > 0 ? (
          <div className="mll-reasons">
            <ReasonPicker
              reasons={reasons.data ?? []}
              isLoading={reasons.isPending}
              isError={reasons.isError}
              selected={reasonCode}
              isLocked={isLocked}
              onSelect={setReasonCode}
            />
          </div>
        ) : null}
        {barState.kind === 'reprint' && barState.blockedReason !== null ? (
          <PuNote tone="bad">{barState.blockedReason}</PuNote>
        ) : null}
        {isLoadingLots ? (
          <div className="mll-loading" role="status">
            <b>{tab === 'UNPRINTED' ? tp.loading : tp.loadingOther}</b>
            {tab === 'UNPRINTED' ? <span>{tp.loadingHint}</span> : null}
          </div>
        ) : null}
      </PuSection>
    ));

  return (
    <main className="pop-ui pu-wh mll-screen" aria-label={t.title}>
      <h1 className="mll-title">{t.title}</h1>
      <PopTopPrinter>
        <PrinterChip
          printers={printers.data}
          selected={headPrinter}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={isLocked}
          onRetry={() => {
            void printers.refetch();
          }}
          onSelect={(name) => {
            setPickedPrinter(name);
            rememberPrinterName(name);
          }}
          showNone
          noneLabel={messages.productionResult.flow.work.printerNone}
        />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={workerNo} />
      {printerChoice.missingStoredName === null ? null : (
        <div className="mll-banner">
          <PuNote tone="warn">{t.printer.storedMissing(printerChoice.missingStoredName)}</PuNote>
        </div>
      )}

      <PuScreen
        className="mll-body"
        actionBar={
          <IssueBar
            state={barState}
            lead={lead}
            unitPicker={issueByLine || tab !== 'VOIDED' ? unitPicker : undefined}
            onIssue={() => {
              if (issueByLine) {
                void collectLines();
              } else if (isReprintTab) {
                if (reasonCode === null || blockedLot !== undefined || selected.length === 0)
                  return;
                setDialog({ kind: 'preview', lots: selected, reprint: true });
              } else if (selectedUnprinted.length > 0) {
                setDialog({ kind: 'preview', lots: selectedUnprinted, reprint: false });
              }
            }}
            onVoid={() => {
              setVoidError(null);
              setDialog({ kind: 'void', lots: selectedWaiting });
            }}
            onStop={batch.stop}
            onResume={batch.resume}
            onConfirm={confirmResults}
            onRetry={() => {
              batch.run(retry.commands, snapshot?.isReprint === true ? null : unit);
            }}
          />
        }
      >
        {findBar}
        <div className="mll-cols">
          {isPoFlow ? poSection : supplierSection}
          {isPoFlow ? lineSection : itemSection}
          {pairSection}
        </div>
      </PuScreen>

      {dialog?.kind === 'batch' && picked !== null && plantId !== null && workerNo !== null ? (
        <BatchDialog
          plantId={plantId}
          workerNo={workerNo}
          group={picked.ref}
          onClose={() => {
            setDialog(null);
          }}
          onCreated={onCreated}
        />
      ) : null}
      {dialog?.kind === 'bulk' ? (
        <BulkPrintDialog
          max={bulkMax}
          existing={Math.max(0, bulkMax - bulkNotYet)}
          byLine={scopedLine !== null}
          unit={unit}
          onCancel={() => {
            setDialog(null);
          }}
          onConfirm={collectBulk}
        />
      ) : null}
      {dialog?.kind === 'revise' && workerNo !== null ? (
        <ReviseDialog
          lot={dialog.lot}
          workerNo={workerNo}
          onClose={() => {
            setDialog(null);
          }}
          onSaved={(lotNo) => {
            setDialog(null);
            refreshLots();
            puToast(tp.revise.saved(lotNo));
          }}
          onDivided={(count) => {
            setDialog(null);
            refreshLots();
            puToast(tp.revise.divide.saved(count));
          }}
          onRejected={(reason) => {
            setDialog(null);
            refreshLots();
            puToast(
              reason === 'alreadyPrinted' ? tp.revise.alreadyPrinted : tp.revise.stateLocked,
              'warn',
            );
          }}
        />
      ) : null}
      {dialog?.kind === 'void' ? (
        <VoidDialog
          lots={dialog.lots}
          isSaving={voidSaving}
          error={voidError}
          onCancel={() => {
            setDialog(null);
          }}
          onConfirm={() => {
            void confirmVoid(dialog.lots);
          }}
        />
      ) : null}
      {dialog?.kind === 'preview' ? (
        <PreviewDialog
          lots={dialog.lots}
          reasonName={dialog.reprint ? reasonName : null}
          onCancel={() => {
            setDialog(null);
          }}
          onPrint={() => {
            startPrint(dialog.lots, dialog.reprint, dialog.fromLines === true);
          }}
        />
      ) : null}
    </main>
  );
};
