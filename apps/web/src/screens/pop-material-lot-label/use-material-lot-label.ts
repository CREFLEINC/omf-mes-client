import { createIdempotencyKey } from '@omf-mes/api-client';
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
import { useEffect, useMemo, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import {
  MATERIAL_LOT_PAGE_MAX,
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
import { reviseMaterialLot } from '../../patterns/material-lot-revise';
import { formatBaseQty } from '../../patterns/package-qty';
import { usePcPage } from '../../patterns/pop-pc';
import { usePopIdentity } from '../../patterns/pop-identity';
import { useLatestScan } from '../../patterns/pop-latest-scan';
import { scanFailureText } from '../../patterns/pop-scan-timeout';
import { puToast } from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { retryCommands, summarize } from './batch-view';
import { PRINT_FAILURE_REASON_CODE } from './codes';
import { type BarState } from './issue-bar';
import { rememberIssueUnit, storedIssueUnit, type IssueUnit } from './issue-unit';
import { isSelectableIn } from './label-table';
import { canEnterLineQty, hasQty, lineIssueOf, pickLotsFor, trimBodyOf } from './line-qty';
import { useBatchIssue, voidMaterialLots, type IssueCommand } from './mutations';
import { isLineCheckable } from './po-tables';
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
import { pairUnprintedOf } from './supplier-list';
import {
  hasFailedPrint,
  isUnprinted,
  isWaiting,
  pairKeyOf,
  toLabelLotFromRow,
  type LabelLot,
  type PairRef,
} from './types';
import type { UnitPeriod } from '../pop-work-history/period';

const t = messages.popMaterialLotLabel;
const tp = t.precreate;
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

export const pairRefOf = (pair: MaterialLotPair): PairRef => ({
  supplierId: pair.supplier.supplierId,
  supplierCode: pair.supplier.code,
  supplierName: pair.supplier.name,
  itemId: pair.item.itemId,
  itemCode: pair.item.code,
  itemName: pair.item.name,
  uomCode: pair.item.baseUomCode,
});

const keyOfRef = (ref: PairRef): string => pairKeyOf(ref.supplierId, ref.itemId);

export const useMaterialLotLabel = ({ isPaged = false }: { isPaged?: boolean } = {}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const { workerNo, plantId = null } = usePopIdentity();
  const batch = useBatchIssue({ workerNo });
  const isIssuing = batch.isRunning;

  const [scanText, setScanText] = useState('');
  const [findQ, setFindQ] = useState('');
  const [due, setDue] = useState<UnitPeriod | null>(null);
  const [pickedSupplier, setPickedSupplier] = useState<PickedSupplier | null>(null);
  const [picked, setPicked] = useState<PickedPair | null>(null);
  const [tab, setTab] = useState<MaterialLotTab>('UNPRINTED');
  const [scanned, setScanned] = useState<ScannedLot | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanFound, setScanFound] = useState<MaterialLotTab | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [unit, setUnit] = useState<IssueUnit>(storedIssueUnit);
  const [snapshot, setSnapshot] = useState<ResultSnapshot | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [voidSaving, setVoidSaving] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);
  const [pickedPo, setPickedPo] = useState<MaterialLotPurchaseOrder | null>(null);
  const [checkedLines, setCheckedLines] = useState<ReadonlySet<number>>(new Set());
  const [lineQty, setLineQty] = useState<ReadonlyMap<number, string>>(new Map());
  const [collecting, setCollecting] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [poRouteMissing, setPoRouteMissing] = useState(false);
  const [openedLineId, setOpenedLineId] = useState<number | null>(null);
  const [leftView, setLeftView] = useState<LeftView>('PO');
  const isPoFlow = !poRouteMissing && leftView === 'PO';
  const known = useRef(new Map<number, LabelLot>());

  const scanInputRef = useRef<HTMLInputElement>(null);

  const supplierPage = usePcPage(findQ.trim());
  const suppliers = useSupplierList(
    plantId === null || isPoFlow ? null : { plantId, q: findQ.trim() },
    isPaged ? supplierPage : null,
  );
  const supplierRows = suppliers.data?.items ?? [];
  const supplierTotal = suppliers.data?.total ?? 0;

  const poPage = usePcPage([findQ.trim(), due]);
  const purchaseOrders = usePurchaseOrderList(
    plantId === null || !isPoFlow ? null : { plantId, q: findQ.trim() },
    due,
    isPaged ? poPage : null,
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
  const isLinePicked = ({ purchaseOrderLineId }: MaterialLotPurchaseOrderLine): boolean => {
    const text = lineQty.get(purchaseOrderLineId);

    return text === undefined ? checkedLines.has(purchaseOrderLineId) : hasQty(text);
  };
  const issueOfLine = (line: MaterialLotPurchaseOrderLine) =>
    lineIssueOf(line, lineQty.get(line.purchaseOrderLineId));
  const checkedLineRows = checkableLines.filter(isLinePicked);
  const checkedLineTotal = checkedLineRows.reduce((sum, line) => sum + issueOfLine(line).sheets, 0);
  const overLine = checkedLineRows.find((line) => issueOfLine(line).isOver) ?? null;
  const hasLineQty = checkedLineRows.some((line) => lineQty.has(line.purchaseOrderLineId));
  const openedLine =
    isPoFlow && picked !== null
      ? (lineRows.find((line) => line.purchaseOrderLineId === openedLineId) ?? null)
      : null;
  const scopedLine = openedLine !== null && isLineAutoCreatable(openedLine) ? openedLine : null;
  const issueByLine =
    isPoFlow && pickedPo !== null && (checkedLineRows.length > 0 || picked === null);

  const pairPage = usePcPage([pickedSupplier?.supplierId, findQ.trim()]);
  const pairs = useSupplierItemList(
    plantId === null || pickedSupplier === null || isPoFlow
      ? null
      : { plantId, supplierId: pickedSupplier.supplierId, q: findQ.trim() },
    isPaged ? pairPage : null,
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
  const lotPage = usePcPage([target, tab]);
  const isCreatedByReading = tab === 'UNPRINTED';
  const isLotsPaged = isPaged && !isCreatedByReading;
  const lots = useLotList(target, tab, isLotsPaged ? lotPage : null);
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
    if (scanned === null || scanned.tab !== tab || (isLotsPaged && lotPage.page > 1))
      return pageLots;

    return [scanned.lot, ...pageLots.filter((each) => each.lotId !== scanned.lot.lotId)];
  }, [pageLots, scanned, tab, isLotsPaged, lotPage.page]);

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

  const clearPicked = (): void => {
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

  const chooseSupplier = (row: MaterialLotSupplier): void => {
    const again = pickedSupplier?.supplierId === row.supplier.supplierId;
    setPickedSupplier(
      again
        ? null
        : { supplierId: row.supplier.supplierId, code: row.supplier.code, name: row.supplier.name },
    );
    setPickedPo(null);
    clearPicked();
  };

  const clearLineQty = (lines: readonly MaterialLotPurchaseOrderLine[]): void => {
    setLineQty((previous) => {
      const next = new Map(previous);

      for (const line of lines) next.delete(line.purchaseOrderLineId);

      return next;
    });
  };

  const changeFind = (next: string): void => {
    setFindQ(next);
  };

  const chooseLeftView = (next: LeftView): void => {
    if (next === leftView) return;

    setLeftView(next);
    setPickedPo(null);
    setPickedSupplier(null);
    clearPicked();
  };

  const changeDue = (next: UnitPeriod | null): void => {
    setDue(next);
    setPickedPo(null);
    setPickedSupplier(null);
    clearPicked();
  };

  const changeScan = (value: string): void => {
    setScanText(value);
    setScanError(null);
    setScanFound(null);
    if (value.trim() === '' && findQ !== '') changeFind('');
  };

  const reset = (): void => {
    changeScan('');
    setDue(null);
    setPickedPo(null);
    setPickedSupplier(null);
    setLineQty(new Map());
    clearPicked();
    poPage.onPage(1);
    supplierPage.onPage(1);
  };

  const choosePo = (po: MaterialLotPurchaseOrder): void => {
    const again = pickedPo?.purchaseOrderId === po.purchaseOrderId;

    setPickedPo(again ? null : po);
    setPickedSupplier(
      again
        ? null
        : { supplierId: po.supplier.supplierId, code: po.supplier.code, name: po.supplier.name },
    );
    clearPicked();
  };

  const setLinesPicked = (
    lines: readonly MaterialLotPurchaseOrderLine[],
    isPicked: boolean,
  ): void => {
    clearSelection();
    setCollectError(null);
    clearLineQty(isPicked ? lines.filter((line) => !isLinePicked(line)) : lines);
    setCheckedLines((previous) => {
      const next = new Set(previous);

      for (const { purchaseOrderLineId } of lines) {
        if (isPicked) next.add(purchaseOrderLineId);
        else next.delete(purchaseOrderLineId);
      }

      return next;
    });
  };

  const toggleLine = (purchaseOrderLineId: number): void => {
    const line = lineRows.find((each) => each.purchaseOrderLineId === purchaseOrderLineId);

    if (line !== undefined) setLinesPicked([line], !isLinePicked(line));
  };

  const selectAllLines = (): void => {
    setLinesPicked(checkableLines, true);
  };

  const changeLineQty = (line: MaterialLotPurchaseOrderLine, text: string): void => {
    if (!canEnterLineQty(line)) return;
    if (text === '') {
      setLinesPicked([line], false);

      return;
    }

    clearSelection();
    setCollectError(null);
    setLineQty((previous) => new Map(previous).set(line.purchaseOrderLineId, text));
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
    if (hasLineQty) {
      puToast(t.pc.lineQtyKept, 'warn');

      return;
    }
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

  const scanning = useLatestScan();
  const [selectRequest, setSelectRequest] = useState<{ text: string } | null>(null);
  useEffect(() => {
    const input = scanInputRef.current;

    if (selectRequest !== null && input?.value.trim() === selectRequest.text) input.select();
  }, [selectRequest]);
  const selectScanText = (text: string): void => {
    setSelectRequest({ text });
  };

  const submitScan = async (value: string): Promise<void> => {
    const text = value.trim();

    setScanError(null);
    setScanFound(null);

    if (!isMaterialLotNoText(text)) {
      scanning.supersede();
      changeFind(text);
      selectScanText(text);

      return;
    }

    if (plantId === null) return;

    setScanText(text);
    selectScanText(text);
    const result = await scanning.look((signal) =>
      lookupMaterialLot(client, plantId, text, signal),
    );
    if (result.kind === 'stale') return;
    if (result.kind === 'failed') {
      setScanError(scanFailureText(result.cause, tp.lookup.failed));

      return;
    }
    const found = result.value;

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
    const keepLines = keepPo && hasLineQty;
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

    if (keepLines) {
      setChecked(new Set());
      puToast(t.pc.lineQtyKept, 'warn');

      return;
    }

    setChecked(new Set([lot.lotId]));
    setScanFound(found.tab);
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
    if (fromLines) clearLineQty(lineRows);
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
            isBlocked: workerNo === null || plantId === null || collecting || overLine !== null,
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
    if (plantId === null || pickedPo === null || checkedLineRows.length === 0 || overLine !== null)
      return;

    setCollecting(true);
    setCollectError(null);
    try {
      const collected: LabelLot[] = [];

      for (const line of checkedLineRows) {
        const ref = lineRefOf(line);
        const { qty, sheets: want } = issueOfLine(line);

        if (ref === null || want === 0) continue;

        const lineTarget: LotsTarget = {
          plantId,
          supplierId: pickedPo.supplier.supplierId,
          itemId: line.item.itemId,
          purchaseOrderLineId: line.purchaseOrderLineId,
        };
        const size = Math.min(want, MATERIAL_LOT_PAGE_MAX);
        const pages = Math.ceil(want / size);
        const lineLots: LabelLot[] = [];

        for (let pageNo = 1; qty !== null || pageNo <= pages; pageNo += 1) {
          const page = await fetchMaterialLots(client, lineTarget, 'UNPRINTED', pageNo, size);

          for (const row of page.items) lineLots.push(toLabelLotFromRow(row, ref));
          if (page.items.length < size) break;
          if (qty !== null) {
            const { rest, trim } = pickLotsFor(lineLots, qty);

            if (rest === 0 || trim !== null) break;
          }
        }

        if (qty === null) {
          collected.push(...lineLots);
          continue;
        }

        const { whole, trim, rest } = pickLotsFor(lineLots, qty);

        collected.push(...whole);
        if (rest === 0) continue;
        if (trim === null) {
          refreshLots();
          setCollectError(
            t.pc.lineQtyShort(line.item.code, formatBaseQty(qty - rest, line.uomCode)),
          );

          return;
        }

        const trimmed = await reviseMaterialLot(client, trim.lotId, trimBodyOf(trim, rest), {
          idempotencyKey: createIdempotencyKey(),
          workerNo,
        });

        collected.push(toLabelLotFromRow(trimmed, ref));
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

  const printedPicked = selectedWaiting.length - selectedUnprinted.length;

  const unprintedCount =
    tab === 'UNPRINTED' && lotsData !== undefined
      ? lotsData.total
      : scopedLine !== null
        ? lineUnprintedOf(scopedLine)
        : pickedRow === null
          ? null
          : pairUnprintedOf(pickedRow);

  const remaining = creatableRemainingOf(generation);
  const lotTotal = lotsData?.total ?? 0;
  const tableShown = snapshot?.lots ?? tableLots;
  const pageSelectable = tableLots.filter((each) => isSelectableIn(tab, each));
  const selectPageLots = (): void => {
    if (hasLineQty) {
      puToast(t.pc.lineQtyKept, 'warn');

      return;
    }
    setCheckedLines(new Set());
    setChecked(
      (previous) =>
        new Set([...(isLotsPaged ? previous : []), ...pageSelectable.map((each) => each.lotId)]),
    );
  };
  const clearPageLots = (): void => {
    const pageIds = new Set(pageSelectable.map((each) => each.lotId));

    setChecked(
      (previous) => new Set(isLotsPaged ? [...previous].filter((id) => !pageIds.has(id)) : []),
    );
  };
  const isLoadingLots =
    target !== null &&
    (lots.isPending || (lots.isFetching && !lots.isFetchingNextPage)) &&
    !isShowingResults;

  const requestIssue = (): void => {
    if (issueByLine) {
      void collectLines();
    } else if (isReprintTab) {
      if (reasonCode === null || blockedLot !== undefined || selected.length === 0) return;
      setDialog({ kind: 'preview', lots: selected, reprint: true });
    } else if (selectedUnprinted.length > 0) {
      setDialog({ kind: 'preview', lots: selectedUnprinted, reprint: false });
    }
  };

  const requestVoid = (): void => {
    setVoidError(null);
    setDialog({ kind: 'void', lots: selectedWaiting });
  };

  const retryPrint = (): void => {
    batch.run(retry.commands, snapshot?.isReprint === true ? null : unit);
  };

  const clearLines = (): void => {
    setLinesPicked(lineRows, false);
  };

  const choosePrinterName = (name: string): void => {
    setPickedPrinter(name);
    rememberPrinterName(name);
  };

  const closeDialog = (): void => {
    setDialog(null);
  };

  const openBatch = (): void => {
    setDialog({ kind: 'batch' });
  };

  const openBulk = (): void => {
    setDialog({ kind: 'bulk' });
  };

  const openRevise = (lot: LabelLot): void => {
    setDialog({ kind: 'revise', lot });
  };

  return {
    batch,
    isPoFlow,
    scanInputRef,
    suppliers,
    supplierRows,
    supplierTotal,
    supplierPage,
    purchaseOrders,
    poRows,
    poTotal,
    poPage,
    poLines,
    lineRows,
    checkableLines,
    checkedLineRows,
    checkedLineTotal,
    lineQty,
    overLine,
    isLinePicked,
    issueOfLine,
    setLinesPicked,
    changeLineQty,
    openedLine,
    scopedLine,
    issueByLine,
    pairs,
    pairRows,
    pairTotal,
    pairPage,
    lots,
    lotPage,
    isLotsPaged,
    generation,
    reasons,
    printers,
    printerChoice,
    headPrinter,
    pickedKey,
    pickedRow,
    tableLots,
    selected,
    selectedUnprinted,
    isReprintTab,
    isLocked,
    isShowingResults,
    isFrozen,
    clearSelection,
    chooseSupplier,
    chooseLeftView,
    changeScan,
    choosePo,
    toggleLine,
    selectAllLines,
    openLine,
    choosePair,
    chooseTab,
    toggle,
    chooseUnit,
    refreshLots,
    submitScan,
    isLooking: scanning.isLooking,
    summary,
    confirmResults,
    barState,
    bulkMax,
    printedPicked,
    unprintedCount,
    remaining,
    lotTotal,
    tableShown,
    pageSelectable,
    selectPageLots,
    clearPageLots,
    isLoadingLots,
    requestIssue,
    requestVoid,
    retryPrint,
    clearLines,
    choosePrinterName,
    scanText,
    due,
    changeDue,
    findQ,
    pickedSupplier,
    picked,
    tab,
    scanned,
    scanError,
    scanFound,
    checked,
    reasonCode,
    unit,
    snapshot,
    pickedPo,
    checkedLines,
    collecting,
    collectError,
    poRouteMissing,
    openedLineId,
    leftView,
    workerNo,
    plantId,
    openBatch,
    openBulk,
    openRevise,
    setReasonCode,
    reasonName,
    startPrint,
    onCreated,
    confirmVoid,
    bulkNotYet,
    collectBulk,
    dialog,
    voidSaving,
    voidError,
    closeDialog,
    reset,
    selectedWaiting,
  };
};

export type MaterialLotLabelWork = ReturnType<typeof useMaterialLotLabel>;
