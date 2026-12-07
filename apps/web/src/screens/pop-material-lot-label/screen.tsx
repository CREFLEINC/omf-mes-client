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
  useMaterialLotPairs,
  useMaterialLotPurchaseOrderLines,
  useMaterialLotPurchaseOrders,
  useMaterialLotSuppliers,
  useMaterialLots,
  type LotsTarget,
} from '../../patterns/material-lot-precreate';
import { formatQty } from '../../patterns/package-qty';
import { usePopIdentity } from '../../patterns/pop-identity';
import { PopSelect } from '../../patterns/pop-select';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuButton,
  PuCols,
  PuCount,
  PuEmpty,
  PuHelpButton,
  PuNote,
  PuPager,
  PuScanField,
  PuScreen,
  PuSection,
  PuSeg,
  puCx,
  puToast,
  useFitCount,
  useFitTableRows,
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
import { PoLineTable, PoTable, isLineCheckable, shortDate } from './po-tables';
import { PreviewDialog } from './preview-dialog';
import { PrinterChip } from './printer-chip';
import { choosePrinter, rememberPrinterName, storedPrinterName } from './printer-choice';
import { usePrinters, useReissueReasons, useShellSelectsPrinter } from './queries';
import { ReasonPicker } from './reason-picker';
import { ReviseDialog } from './revise-dialog';
import { ItemTable, SupplierList, pairUnprintedOf } from './supplier-list';
import { isWaiting, pairKeyOf, toLabelLotFromRow, type LabelLot, type PairRef } from './types';
import { VoidDialog } from './void-dialog';
import './uniform.css';

const t = messages.popMaterialLotLabel;
const tp = t.precreate;
const tc = tp.threeCols;
const tpo = tp.po;

/** 라벨을 낼 수 없는 LOT 품질 상태 — 서버 `qualifyDocumentIssueTarget`(MATERIAL_LOT_LABEL)이 검사 대기·정상만 받는다. */
const LABEL_LOCKED_LOT_STATUS: readonly string[] = ['DEFECTIVE', 'SCRAPPED'];

/** 발행 결과를 그리는 동안 붙잡아 둔 표 — 찍은 LOT 이 목록에서 바뀌어도 「확인」 전까지 결과와 함께 남는다. */
interface ResultSnapshot {
  lots: LabelLot[];
  isReprint: boolean;
  /** 발주 품목을 체크해 찍었다 — 결과는 오른쪽 칸에 P/O 이름으로 따로 보인다(LOT 탭 자리를 빌리지 않는다). */
  fromLines: boolean;
}

type DialogState =
  | { kind: 'batch' }
  | { kind: 'bulk' }
  | { kind: 'revise'; lot: LabelLot }
  | { kind: 'void'; lots: LabelLot[] }
  | { kind: 'preview'; lots: LabelLot[]; reprint: boolean; fromLines?: boolean }
  | null;

/** 고른 공급사 — 공급사 칸 줄 또는 번호 스캔이 정한다. */
interface PickedSupplier {
  supplierId: number;
  code: string;
  name: string;
}

/**
 * 왼쪽 목록 — P/O 표 또는 공급사 칸(→ 품목 표). 공급사 칸은 P/O 없이 들어온 자재의 길이다: 품목을 고르면
 * LOT 탭에서 [자재 관리 LOT 생성]으로 수동으로 만든다(사용자 지시 2026-12-01).
 */
type LeftView = 'PO' | 'SUPPLIER';

/** 고른 공급사·품목 — 품목 표 줄(`row`)이 있으면 수 · 기본값을 함께 보인다. 번호 스캔으로 고르면 줄이 없을 수 있다. */
interface PickedPair {
  ref: PairRef;
  row: MaterialLotPair | null;
}

/** 번호 스캔으로 찾은 LOT — 그 탭 표 맨 위에 골라 둔다(FR-021). */
interface ScannedLot {
  lot: LabelLot;
  tab: MaterialLotTab;
}

/** 발행 단위 타일 값 — 「전체」는 `all`. */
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

/**
 * `P-01-01` 자재 관리 LOT 라벨 (POP) — 005 · #1751 세 칸 · 피처 014(omf-all-around#349 · 시안 P0101 5판 · screens/P-01-01.md).
 *
 * ```
 * ┌ 공급사 ──────────┐┌ 품목 · 대한포장 ─────────────────┐┌ 품목코드 · 품목명 · 공급사 · 기본 단위  [?] [+ 생성] ┐
 * │ 스캔 또는 찾기       ││ 품목코드│품목명│미출력│출력됨│IQC│최근 발행 ││ 기본 100 EA · ROLL 10 × 10 (품목 기본값)        │
 * │ 대한포장   미출력 47  ││ 00022S │포장 필름│ 45 │ 5 │검사│11-23 ││ [미출력 45 | 출력됨(입하 전) | 입하된 | 폐기]     │
 * │ …                 ││ 00031S │포장 테이프│2 기본값 없음│…    ││ [선택 해제] [+ 자재 관리 LOT 생성]              │
 * │ 총 18건 ‹ 1/1 ›    ││ 총 3건 ‹ 1/1 ›                    ││ 표 · 아직 만들지 않은 37건 포함    총 45건 ‹ 1/6 › │
 * └─────────────────┘└─────────────────────────────────┘└──────────────────────────────────────────────┘
 * 작업 줄: 발행 단위 [10장 ▾] [입하 대기 N개 폐기] [라벨 N장 발행]  (출력됨 · 입하된 탭: [N장 재인쇄] + 사유)
 * [P/O] 탭도 같은 세 칸이다 — P/O 표 · 발주 품목(체크) · 연 줄의 LOT 탭(안 B, 사용자 2026-12-01). 연 줄의 LOT 만
 * 보이고 [자재 관리 LOT 생성]은 없다 — P/O 에 없는 라벨은 [공급사] 탭에서 만든다.
 * ```
 *
 * ⭐ 세 칸은 #1751 짜임 그대로(폭 280 · 640 · 나머지, 1100px 이하 220 · 260, 공급사 칸 접기 56). 공급사 칸
 *    (`material-lot-suppliers`) · 품목 표(`material-lot-pairs?supplierId`) · 상세 탭 모두 서버 쪽 나눔이다 —
 *    공장 전체를 한 번에 받던 목록과 20초 다시 받기는 없앴다(FR-010). 찾기 글자는 두 칸을 함께 거른다.
 * ⭐ 품목을 고르면 서버가 미입고 P/O 남은 양 중 이 쪽에 필요한 만큼만 LOT 을 만든다(FR-001 · FR-008). 그동안
 *    상세를 덮어 「자재 관리 LOT 을 조회하고 생성하고 있습니다」를 보인다(FR-013).
 * ⭐ 인쇄 길(발행 기록 → 라벨 짜기 → 셸 인쇄 → 결과 보고) · 발행 단위 · 결과 표 · 다시 발행은 그대로다.
 * ⚠ 화면을 열자마자 고르지 않는다 — 품목을 고르는 순간 LOT 이 만들어진다(시안 ①).
 */
export const PopMaterialLotLabelScreen = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const createNoteId = useId();
  const { workerNo, plantId = null } = usePopIdentity();
  const batch = useBatchIssue({ workerNo });
  const isIssuing = batch.isRunning;

  const [scanText, setScanText] = useState('');
  /** 찾기 글자 — 공급사 칸 · 품목 표를 함께 거른다(서버 `q`). */
  const [findQ, setFindQ] = useState('');
  const [supplierPage, setSupplierPage] = useState(1);
  const [itemPage, setItemPage] = useState(1);
  const [pickedSupplier, setPickedSupplier] = useState<PickedSupplier | null>(null);
  const [folded, setFolded] = useState(false);
  const [picked, setPicked] = useState<PickedPair | null>(null);
  const [tab, setTab] = useState<MaterialLotTab>('UNPRINTED');
  const [lotPage, setLotPage] = useState(1);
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
  /*
   * ── P/O → 발주 품목 체크 → 출력(사용자 지시 2026-11-30 · 안 B 세 칸 2026-12-01) ──
   * [공급사] 탭과 같은 세 칸: 왼쪽 P/O 표(공급사 · 발주번호 · 발주일 · 납기 · 품목 · 미출력), 가운데 고른 P/O 의
   * 발주 품목(체크 · [전체 선택]), 오른쪽 품목 줄을 눌러 연 그 줄의 LOT 탭 넷(`picked` · `openedLineId`).
   * 두 표에 체크 칸이 함께 보이므로 한 표에서 고르면 다른 표의 체크는 풀린다 — 아래 [라벨 발행]은 체크한 쪽을 찍는다.
   * P/O 경로가 없는 옛 서버면(404) 옛 세 칸(공급사 칸 → 품목 표)이다(`poRouteMissing`).
   * 왼쪽 칸 머리 탭 [P/O | 공급사]로 옛 세 칸을 고를 수도 있다 — P/O 없이 들어온 자재를 수동으로 만드는 길(`leftView`).
   */
  const [pickedPo, setPickedPo] = useState<MaterialLotPurchaseOrder | null>(null);
  const [poPage, setPoPage] = useState(1);
  const [linePage, setLinePage] = useState(1);
  const [checkedLines, setCheckedLines] = useState<ReadonlySet<number>>(new Set());
  const [collecting, setCollecting] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [poRouteMissing, setPoRouteMissing] = useState(false);
  /** 오른쪽 칸에 LOT 탭을 연 발주 품목 줄 — 같은 품목이 두 줄이어도 연 줄만 표시한다. */
  const [openedLineId, setOpenedLineId] = useState<number | null>(null);
  const [leftView, setLeftView] = useState<LeftView>('PO');
  const isPoFlow = !poRouteMissing && leftView === 'PO';
  /** 받은 쪽들에서 본 LOT — 쪽을 넘겨도 고른 줄을 잃지 않는다. */
  const known = useRef(new Map<number, LabelLot>());

  /* 쪽 넘김(규칙 1) — 한 쪽 건수는 구획 높이에 들어가는 만큼. */
  const supplierFitRef = useRef<HTMLUListElement>(null);
  const itemFitRef = useRef<HTMLDivElement>(null);
  const poFitRef = useRef<HTMLDivElement>(null);
  const lineFitRef = useRef<HTMLDivElement>(null);
  const tableFitRef = useRef<HTMLDivElement>(null);
  /** 스캔 · 찾기 줄의 입력 — 넣은 값을 남겨 두고 골라 두어 다음 스캔이 그 값을 바꿔 쓰게 한다(시안 6판). */
  const scanInputRef = useRef<HTMLInputElement>(null);
  const supplierSize = useFitCount(supplierFitRef, { fallback: 6 });
  const itemSize = useFitTableRows(itemFitRef, { fallback: 8 });
  const poSize = useFitTableRows(poFitRef, { fallback: 8 });
  const lineSize = useFitTableRows(lineFitRef, {
    fallback: 8,
    resetKey: `${String(pickedPo?.purchaseOrderId ?? '')}|${String(linePage)}`,
  });
  /* 고른 품목 · 탭 · 쪽 · 스캔이 바뀌면 진동 막기 천장을 푼다(pager `resetKey`, T054). */
  const rowSize = useFitTableRows(tableFitRef, {
    fallback: 5,
    resetKey: `${picked === null ? '' : keyOfRef(picked.ref)}|${tab}|${String(lotPage)}|${String(scanned?.lot.lotId ?? '')}`,
  });

  const suppliers = useMaterialLotSuppliers(
    plantId === null || isPoFlow
      ? null
      : { plantId, q: findQ, page: supplierPage, size: supplierSize },
  );
  const supplierRows = suppliers.data?.items ?? [];
  const supplierTotal = suppliers.data?.total ?? 0;

  const purchaseOrders = useMaterialLotPurchaseOrders(
    plantId === null || !isPoFlow ? null : { plantId, q: findQ, page: poPage, size: poSize },
  );
  /* 한 번 404 를 보면 이 화면에서는 옛 품목 표로 머문다 — 공급사를 바꿀 때마다 깜빡이지 않게. */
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
  const linePages = Math.max(1, Math.ceil(lineRows.length / Math.max(1, lineSize)));
  const lineShown = lineRows.slice(
    (Math.min(linePage, linePages) - 1) * lineSize,
    Math.min(linePage, linePages) * lineSize,
  );
  const checkableLines = lineRows.filter(isLineCheckable);
  const checkedLineRows = checkableLines.filter((line) =>
    checkedLines.has(line.purchaseOrderLineId),
  );
  const checkedLineTotal = checkedLineRows.reduce((sum, line) => sum + lineUnprintedOf(line), 0);
  /** 연 줄 — 오른쪽 LOT 칸 머리 아래에 발주 · 남음 · 납기 · IQC 를 적는다. */
  const openedLine =
    isPoFlow && picked !== null
      ? (lineRows.find((line) => line.purchaseOrderLineId === openedLineId) ?? null)
      : null;
  /**
   * 연 줄의 LOT 만 본다(사용자 2026-12-01) — 줄의 미출력 수 · LOT 표 · 발행 장수 · [일괄 출력]이 같은 범위를 센다.
   * 서버는 그 줄 몫 자동 LOT 만 준다(수동 LOT 은 빠진다). 그래서 자동으로 만들 수 없는 줄(기본값 · 환산 없음,
   * 단위 다름)은 거르지 않고 공급사 · 품목 전체를 보이며 [자재 관리 LOT 생성]을 둔다 — 그 줄의 LOT 은 수동뿐이다.
   */
  const scopedLine = openedLine !== null && isLineAutoCreatable(openedLine) ? openedLine : null;
  /** [라벨 발행]이 발주 품목을 찍는가 — 품목을 체크했거나, 아직 LOT 탭을 열지 않았다. 아니면 체크한 LOT 을 찍는다. */
  const issueByLine =
    isPoFlow && pickedPo !== null && (checkedLineRows.length > 0 || picked === null);

  const pairs = useMaterialLotPairs(
    plantId === null || pickedSupplier === null || isPoFlow
      ? null
      : {
          plantId,
          supplierId: pickedSupplier.supplierId,
          q: findQ,
          page: itemPage,
          size: itemSize,
        },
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
  /*
   * 스캔한 LOT 은 그 탭 표 맨 위에 한 줄 더 붙는다(FR-021) — 그동안은 한 쪽을 한 줄 작게 받아 칸을 넘지 않게 한다(T059).
   * 고정 줄은 스캔 직후 그 탭 · 첫 보기에서만 — 탭이나 쪽을 바꾸면 풀린다(chooseTab · 쪽 넘김).
   */
  const isScanPinned = scanned !== null && scanned.tab === tab;
  const lotSize = isScanPinned ? Math.max(1, rowSize - 1) : rowSize;
  const lots = useMaterialLots(target, tab, lotPage, lotSize);
  const lotsData = lots.data;
  const generation = tab === 'UNPRINTED' ? (lotsData?.generation ?? null) : null;

  const reasons = useReissueReasons(true);
  const printers = usePrinters();
  /*
   * 프린터 선택(2단계 검증 2026-10-16) — 고른 것 → 단말에 기억해 둔 것 → 셸의 출력 대상.
   * ⛔ 셸이 고른 프린터를 받지 못하면(브라우저·옛 설치본) 기억해 둔 값을 쓰지 않는다.
   */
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
  /* 품목 표 줄이 다시 오면(수가 바뀜) 그 줄로 바꿔 든다. */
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

  /* 스캔한 LOT 은 그 탭 표 맨 위에(FR-021). */
  const tableLots = useMemo(() => {
    if (scanned === null || scanned.tab !== tab) return pageLots;

    return [scanned.lot, ...pageLots.filter((each) => each.lotId !== scanned.lot.lotId)];
  }, [pageLots, scanned, tab]);

  const selected = [...checked].flatMap((lotId) => {
    const found = known.current.get(lotId);

    return found === undefined ? [] : [found];
  });
  const selectedWaiting = selected.filter(isWaiting);
  const selectedUnprinted = selectedWaiting.filter((each) => each.lastIssue === null);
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

  /** 공급사를 고르면 품목 표가 그 공급사 품목으로 바뀐다 — 품목은 고르지 않는다(고르면 LOT 이 생긴다). */
  const chooseSupplier = (row: MaterialLotSupplier): void => {
    /* 고른 공급사를 다시 누르면 푼다(목록 공통 · #358). */
    const again = pickedSupplier?.supplierId === row.supplier.supplierId;
    setPickedSupplier(
      again
        ? null
        : { supplierId: row.supplier.supplierId, code: row.supplier.code, name: row.supplier.name },
    );
    setItemPage(1);
    setPoPage(1);
    setPickedPo(null);
    setLinePage(1);
    setCheckedLines(new Set());
    setCollectError(null);
    setPicked(null);
    setOpenedLineId(null);
    setTab('UNPRINTED');
    setLotPage(1);
    setScanned(null);
    setScanFound(null);
    setReasonCode(null);
    clearSelection();
  };

  const changeFind = (next: string): void => {
    setFindQ(next);
    setSupplierPage(1);
    setItemPage(1);
    setPoPage(1);
  };

  /** 왼쪽 목록을 바꾸면 고른 것을 모두 푼다. 찾기 글자는 그대로 — 찾는 P/O 가 없을 때 같은 글자로 공급사를 찾는다. */
  const chooseLeftView = (next: LeftView): void => {
    if (next === leftView) return;

    setLeftView(next);
    setPickedPo(null);
    setPickedSupplier(null);
    setSupplierPage(1);
    setItemPage(1);
    setPoPage(1);
    setLinePage(1);
    setCheckedLines(new Set());
    setCollectError(null);
    setPicked(null);
    setOpenedLineId(null);
    setTab('UNPRINTED');
    setLotPage(1);
    setScanned(null);
    setScanFound(null);
    setReasonCode(null);
    clearSelection();
  };

  /** P/O 를 고르면 오른쪽이 그 P/O 의 발주 품목 표로 바뀐다. 다시 누르면 푼다(목록 공통 · #358). */
  const choosePo = (po: MaterialLotPurchaseOrder): void => {
    const again = pickedPo?.purchaseOrderId === po.purchaseOrderId;

    setPickedPo(again ? null : po);
    setPickedSupplier(
      again
        ? null
        : { supplierId: po.supplier.supplierId, code: po.supplier.code, name: po.supplier.name },
    );
    setLinePage(1);
    setCheckedLines(new Set());
    setCollectError(null);
    setPicked(null);
    setOpenedLineId(null);
    setTab('UNPRINTED');
    setLotPage(1);
    setScanned(null);
    setScanFound(null);
    setReasonCode(null);
    clearSelection();
  };

  /** 발주 품목을 체크하면 LOT 체크는 풀린다 — 아래 [라벨 발행]이 찍는 것은 한쪽뿐이다. */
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

  /**
   * 발주 품목 줄을 누르면 오른쪽 칸에 그 줄의 LOT 탭 넷(재인쇄 · 폐기 · 수정)을 연다 — 그 줄의 LOT 만 보인다
   * (`scopedLine`). 발주 품목 표는 그대로 남아 다른 줄을 누르면 오른쪽만 바뀐다. 연 줄을 다시 누르면 닫는다
   * (목록 공통 · #358).
   */
  const openLine = (line: MaterialLotPurchaseOrderLine): void => {
    const ref = lineRefOf(line);

    if (ref === null) return;
    const again = openedLineId === line.purchaseOrderLineId && picked !== null;

    setPicked(again ? null : { ref, row: null });
    setOpenedLineId(again ? null : line.purchaseOrderLineId);
    setTab('UNPRINTED');
    setLotPage(1);
    setScanned(null);
    setScanFound(null);
    setReasonCode(null);
    clearSelection();
  };

  const choosePair = (next: PickedPair): void => {
    /* 고른 품목을 다시 누르면 푼다(목록 공통 · #358). */
    setPicked(pickedKey === keyOfRef(next.ref) ? null : next);
    setTab('UNPRINTED');
    setLotPage(1);
    setScanned(null);
    setScanFound(null);
    setReasonCode(null);
    clearSelection();
  };

  const chooseTab = (next: MaterialLotTab): void => {
    if (next === tab) return;
    setTab(next);
    setLotPage(1);
    setReasonCode(null);
    setScanned(null);
    setScanFound(null);
    clearSelection();
  };

  /** LOT 을 체크하면 발주 품목 체크는 풀린다(`toggleLine` 과 짝). */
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

  /**
   * 「스캔 또는 찾기」(FR-021) — 자재 관리 LOT 번호면 공장 전체에서 찾아 그 공급사(공급사 칸) · 품목(품목 표) ·
   * 탭을 열고 맨 위에 골라 둔다. 번호가 아닌 글자는 공급사 칸 · 품목 표를 함께 거른다(서버 `q`).
   */
  /* 넣은 값 골라 두기 — 그린 직후(effect)에 해서, 이어 들어오는 입력이 반쯤 골라진 값에 섞이지 않게 한다. */
  const [selectTick, setSelectTick] = useState(0);
  useEffect(() => {
    if (selectTick > 0) scanInputRef.current?.select();
  }, [selectTick]);
  const selectScanText = (): void => {
    setSelectTick((tick) => tick + 1);
  };

  /** 줄의 [지우기] — 넣은 값 · 찾기 · 결과를 지운다. 고른 공급사 · 품목은 그대로. */
  const clearScan = (): void => {
    setScanText('');
    setScanError(null);
    setScanFound(null);
    if (findQ !== '') changeFind('');
    scanInputRef.current?.focus();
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

      /* 넣은 번호는 줄에 남긴다 — 무엇을 찍었는지 보이게. 골라 두어 다음 스캔이 바꿔 쓴다(시안 6판). */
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

      /* 두 칸 모두 골라 둔다 — 찾기 글자는 비워 그 공급사 · 품목이 칸에 서게 한다. */
      if (findQ !== '') changeFind('');
      if (pickedSupplier?.supplierId !== ref.supplierId) setItemPage(1);
      setPickedSupplier({
        supplierId: ref.supplierId,
        code: ref.supplierCode,
        name: ref.supplierName,
      });
      /*
       * 같은 공급사의 P/O 를 보고 있고 찾은 LOT 이 그 P/O 줄 몫이면 그 줄을 연 줄로 표시한다. 줄을 열면 그 줄의
       * LOT 만 보이므로(`scopedLine`), 다른 P/O 몫 · 수동 LOT 은 줄을 열지 않고 공급사 · 품목 전체로 보인다.
       */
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
      setLotPage(1);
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

  /** 미리 보기에서 [인쇄] — 첫 발행은 미출력 입하 대기 LOT 만, 재인쇄는 고른 LOT 을 사유와 함께. */
  const startPrint = (
    printLots: readonly LabelLot[],
    reprint: boolean,
    fromLines: boolean,
  ): void => {
    if (workerNo === null || printLots.length === 0) return;

    const commands: IssueCommand[] = printLots.map((each) =>
      reprint
        ? { ...base, lot: each, reissueReasonCode: reasonCode }
        : { ...base, lot: each, reissueReasonCode: null, verifyUnissued: true },
    );

    setDialog(null);
    /* 결과 표는 그때 보이던 줄 + 찍는 줄(다른 쪽에서 고른 것)이다. */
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
  /* 발주 품목에서 찍으면 진행 줄은 P/O 번호로 말한다. */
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
            /* 발주 품목 체크 — 폐기는 LOT 탭에서 LOT 을 골라 한다(여기서는 꺼 둔다). */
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

  /*
   * 발행 · 재인쇄 결과는 아래 가운데 알림으로 낸다(규칙 13).
   * ⭐ **다 나왔으면 [확인]을 기다리지 않는다**(사용자 지시 2026-11-24) — 알림만 남기고 결과 표를 바로 걷는다.
   *   보낸 장이 하나라도 안 나왔거나 건너뛰었으면(다른 단말이 먼저 찍음 등) 결과 표 · [확인]이 남는다.
   */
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
    /* 만든 LOT 을 고른 채로 둔다 — 바로 라벨을 발행하게(screens/P-01-01.md). */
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

  /*
   * 일괄 출력(FR-015) — 넣을 수 있는 최대는 미출력 탭 총 건수(아직 만들지 않은 몫 포함). 미출력 탭을 받았으면 그
   * 응답, 아니면 연 줄(`scopedLine`) 또는 품목 표 줄의 미출력(만든 것 + 아직 만들지 않은 몫).
   */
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

  /**
   * 미출력 차례 1~N 을 모은다 — 서버 쪽(최대 200)을 이어 받으면 모자란 몫은 서버가 만든다(US4-1c). 모은 LOT 은
   * 지금 출력 흐름(미리 보기 → 발행 단위마다 멈춤 → 실패 처리)으로 넘긴다.
   */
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

    const printLots = collected.slice(0, count).filter((each) => each.lastIssue === null);

    for (const each of printLots) known.current.set(each.lotId, each);
    refreshLots();
    setDialog(printLots.length === 0 ? null : { kind: 'preview', lots: printLots, reprint: false });
  };

  /**
   * 체크한 발주 품목의 미출력 LOT 을 모은다 — 라인마다 그 라인 몫만 받고(모자란 몫은 서버가 그 라인에서만 만든다),
   * 모은 LOT 은 지금 출력 흐름(미리 보기 → 발행 단위마다 멈춤 → 실패 처리)으로 넘긴다.
   */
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

      const printLots = collected.filter((each) => isWaiting(each) && each.lastIssue === null);

      for (const each of printLots) known.current.set(each.lotId, each);
      refreshLots();
      setDialog(
        printLots.length === 0
          ? null
          : { kind: 'preview', lots: printLots, reprint: false, fromLines: true },
      );
    } catch {
      /* 그 사이 라인이 닫혔거나 바뀌었을 수 있다(400 INVALID) — 표를 다시 받아 지금 모습을 보인다. */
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

  /*
   * ── 스캔 · 찾기 줄(시안 6판 · 사용자 2026-11-24): 공급사 칸 + 품목 표 위에 걸친 넓은 줄 ──
   * 위 단 칸 이름 · [지우기] · [직접 입력], 가운데 단 넣은 값 전체, 아래 단 결과(찾음 · 없는 번호 · 찾은 수).
   */
  const findSummary =
    findQ !== '' && scanError === null && scanFound === null
      ? isPoFlow
        ? tpo.findResult(findQ, poTotal)
        : tp.findResult(findQ, supplierTotal)
      : null;
  const findBar = (
    <div className={puCx('mll-findbar', scanError !== null && 'is-bad')}>
      <PuScanField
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
      {scanText !== '' || findQ !== '' ? (
        <PuButton size="sm" className="mll-find-clear" disabled={isFrozen} onClick={clearScan}>
          {tp.scanClear}
        </PuButton>
      ) : null}
    </div>
  );

  /** 왼쪽 칸 머리 탭 [P/O | 공급사] — 옛 서버(404)면 P/O 가 없으니 그리지 않는다. */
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

  /* ── 첫째 칸: 공급사(서버 쪽, #1751 접기) — 스캔 · 찾기 칸은 위 줄로 옮김(시안 6판) ── */
  const leftSection = (
    <PuSection
      className="mll-left"
      title={leftViewTabs === undefined ? tc.suppliers : undefined}
      head={leftViewTabs}
      label={tc.suppliers}
      fold={{ label: tc.suppliers, folded, onChange: setFolded }}
      split
    >
      <div className="mll-left-top">
        {plantId === null ? (
          <PuEmpty icon="info" title={t.work.noPlant} />
        ) : suppliers.isError ? (
          listProblem(suppliers)
        ) : suppliers.isPending ? null : supplierRows.length === 0 ? (
          <PuEmpty icon="search" title={findQ === '' ? tc.emptySuppliers : tc.noMatchSuppliers} />
        ) : (
          <SupplierList
            suppliers={supplierRows}
            selectedId={pickedSupplier?.supplierId ?? null}
            isLocked={isFrozen}
            onSelect={chooseSupplier}
            fitRef={supplierFitRef}
          />
        )}
      </div>
      <PuPager
        label={tc.suppliers}
        total={supplierTotal}
        page={supplierPage}
        pages={Math.max(1, Math.ceil(supplierTotal / Math.max(1, supplierSize)))}
        onPage={setSupplierPage}
      />
    </PuSection>
  );

  /* ── 둘째 칸: 고른 공급사의 품목 표(서버 쪽, #1751) ── */
  const itemSection = (
    <PuSection
      className="mll-mid"
      title={pickedSupplier === null ? tc.items : tc.itemsOf(pickedSupplier.name)}
      split
    >
      {pickedSupplier === null ? (
        <PuEmpty icon="box" title={tc.pickSupplier} hint={tc.pickSupplierHint} />
      ) : pairs.isError ? (
        listProblem(pairs)
      ) : pairs.isPending ? (
        <div className="mll-mid-empty" />
      ) : pairRows.length === 0 ? (
        <PuEmpty icon="search" title={tc.emptyItems} />
      ) : (
        <ItemTable
          pairs={pairRows}
          selectedKey={pickedKey}
          isLocked={isFrozen}
          onSelect={(row) => {
            choosePair({ ref: pairRefOf(row), row });
          }}
          fitRef={itemFitRef}
        />
      )}
      <PuPager
        label={tc.items}
        total={pairTotal}
        page={itemPage}
        pages={Math.max(1, Math.ceil(pairTotal / Math.max(1, itemSize)))}
        onPage={setItemPage}
      />
    </PuSection>
  );

  /* ── 왼쪽: 공급사 · 발주번호 · 발주일 · 납기 · 품목 · 미출력 한 표(사용자 지시 2026-11-30) ── */
  const poSection = (
    <PuSection className="mll-po-left" head={leftViewTabs} label={tpo.title} split>
      {plantId === null ? (
        <PuEmpty icon="info" title={t.work.noPlant} />
      ) : purchaseOrders.isError ? (
        isMissingRoute(purchaseOrders.error) ? null : (
          listProblem(purchaseOrders)
        )
      ) : purchaseOrders.isPending ? (
        <div className="mll-mid-empty" />
      ) : poRows.length === 0 ? (
        /* P/O 없이 들어온 자재는 공급사 칸에서 품목을 골라 수동으로 만든다 — 찾던 글자를 그대로 넘긴다. */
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
        <PoTable
          orders={poRows}
          selectedId={pickedPo?.purchaseOrderId ?? null}
          isLocked={isFrozen || collecting}
          onSelect={choosePo}
          fitRef={poFitRef}
        />
      )}
      <PuPager
        label={tpo.title}
        total={poTotal}
        page={poPage}
        pages={Math.max(1, Math.ceil(poTotal / Math.max(1, poSize)))}
        onPage={setPoPage}
      />
    </PuSection>
  );

  /** 발행 단위 고르기 — 아래 작업 줄 [폐기] 왼쪽 한 곳(안 B, 사용자 2026-12-01). 발주 품목 · LOT 어느 쪽을 찍든 같다. */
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

  /*
   * ── 가운데 칸(발주 품목): 고른 P/O 의 품목 — 체크 · [전체 선택] · [선택 해제] ──
   * LOT 탭을 열어도 이 표는 남는다(안 B 세 칸, 사용자 2026-12-01). 발주 품목을 찍은 결과는 오른쪽 칸에 보인다.
   */
  const lineSection = (
    <PuSection
      className="mll-mid mll-lines"
      labelId={`${createNoteId}-po`}
      title={pickedPo === null ? tpo.lines : tpo.linesTitle(pickedPo.purchaseOrderNo)}
    >
      {pickedPo === null ? (
        <PuEmpty icon="box" title={tpo.pickPo} />
      ) : (
        <>
          {collectError === null ? null : <PuNote tone="bad">{collectError}</PuNote>}
          {hasStatusNote || unit === null || checkedLineTotal <= unit ? null : (
            <PuNote>{t.bar.unitNote(unit)}</PuNote>
          )}
          {/* [전체 선택] · [선택 해제]는 단추 하나 — 체크한 줄이 있으면 해제, 없으면 전체 선택(사용자 2026-12-01). */}
          <div className="mll-units">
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
          </div>
          {poLines.isError ? (
            listProblem(poLines)
          ) : poLines.isPending ? (
            <div className="mll-mid-empty" />
          ) : lineRows.length === 0 ? (
            <PuEmpty icon="box" title={tpo.emptyLines} />
          ) : (
            <PoLineTable
              lines={lineShown}
              checked={checkedLines}
              openedId={picked === null ? null : openedLineId}
              isLocked={isFrozen || collecting}
              onToggle={toggleLine}
              onOpen={openLine}
              label={tpo.linesTitle(pickedPo.purchaseOrderNo)}
              fitRef={lineFitRef}
            />
          )}
          <div className="mll-foot">
            <PuPager
              label={tpo.linesTitle(pickedPo.purchaseOrderNo)}
              total={lineRows.length}
              page={Math.min(linePage, linePages)}
              pages={linePages}
              onPage={setLinePage}
            />
          </div>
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

  /* ── 오른쪽 ── */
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
          /* 결과를 「확인」하기 전에는 보기를 바꾸지 않는다 — 결과가 어느 보기의 것인지 흐려진다. */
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

  /** 표 자리의 알림(FR-005 · FR-012 · SC-005) — 빈 표만 남기지 않는다. */
  const renderGenerationNotice = () => {
    if (tab !== 'UNPRINTED' || generation === null) return null;

    /*
     * 기본값 · 환산이 없으면 서버가 P/O 줄마다 남은 양 전체를 LOT 하나로 만든다(#1204) — 포장 단위로 나누게 한다.
     * 서버는 나눈 뒤에도 같은 상태를 주므로, 연 줄에서는 LOT 이 하나일 때만 알린다(나눈 뒤에는 걷는다).
     */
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
    /*
     * 연 줄의 LOT 만 볼 때는 «찍을 것이 없다»만 말한다 — 서버는 미출력도 만들 몫도 없으면 NO_OPEN_PO 로 답하지만,
     * 그 줄의 P/O 는 바로 위에 보이고 이 칸에는 [자재 관리 LOT 생성]도 없다(P/O 에 없는 라벨은 [공급사] 탭).
     */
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
  /* [전체 선택]이 고르는 범위 — 이 쪽에 보이는 고를 수 있는 LOT. 쪽을 넘는 장수는 [일괄 출력]으로 찍는다. */
  const pageSelectable = tableLots.filter((each) => isSelectableIn(tab, each));
  const selectPageLots = (): void => {
    setCheckedLines(new Set());
    setChecked(new Set(pageSelectable.map((each) => each.lotId)));
  };
  const isLoadingLots = target !== null && (lots.isPending || lots.isFetching) && !isShowingResults;

  /*
   * 발주 품목에서 연 품목이면 머리는 품목코드 · 품목명만 두고, 그 아래 줄에 공급사와 연 줄의 발주 · 남음 · 납기 · IQC 를
   * 적는다(안 B — 발주 품목 표에서 뺀 칸). 발주 · 남음은 라인 단위로.
   */
  const lineFacts =
    openedLine === null || pickedPo === null ? null : (
      <div className="mll-facts">
        <span className="mll-head-field">
          <small>{t.work.fields.supplier}</small>
          <span className="mll-head-value">{pickedPo.supplier.name}</span>
        </span>
        <span className="mll-head-field">
          <small>{tpo.lineColumns.ordered}</small>
          <span className="mll-head-value">
            {formatQty(openedLine.orderedQty)} <small>{openedLine.uomCode}</small>
          </span>
        </span>
        <span className="mll-head-field">
          <small>{tpo.lineColumns.remaining}</small>
          <span className="mll-head-value">
            {formatQty(openedLine.remainingQty)} <small>{openedLine.uomCode}</small>
          </span>
        </span>
        <span className="mll-head-field">
          <small>{tpo.columns.dueDate}</small>
          <span className="mll-head-value">{shortDate(pickedPo.expectedReceiptDate)}</span>
        </span>
        <span className="mll-head-field">
          <small>{tpo.lineColumns.iqc}</small>
          <span className="mll-head-value">
            {openedLine.inspectionRequired ? tc.iqcRequired : t.pairs.none}
          </span>
        </span>
      </div>
    );

  /* 발주 품목을 찍은 결과 — 오른쪽 칸에 P/O 이름으로(LOT 탭 머리는 연 품목 하나의 이름이라 빌리지 않는다). */
  const lineResultSection =
    snapshot?.fromLines === true ? (
      <PuSection
        className="mll-right"
        labelId={`${createNoteId}-result`}
        title={pickedPo === null ? tpo.lines : tpo.resultTitle(pickedPo.purchaseOrderNo)}
        meta={<b>{t.work.resultSummary(summary.printed, summary.unfinished.length)}</b>}
      >
        {hasStatusNote ? statusNote : null}
        <LabelTable
          tab="UNPRINTED"
          lots={snapshot.lots}
          checked={checked}
          onToggle={toggle}
          isLocked={isLocked}
          showResults
          batch={batch}
          label={pickedPo === null ? tpo.lines : tpo.resultTitle(pickedPo.purchaseOrderNo)}
          fitRef={tableFitRef}
        />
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
        title={
          <>
            <span className="mll-head-field">
              <small>{t.work.fields.itemCode}</small>
              <span className="mll-head-name">{picked.ref.itemCode}</span>
            </span>
            <span className="mll-head-field">
              <small>{t.work.fields.itemName}</small>
              <span className="mll-head-name">{picked.ref.itemName}</span>
            </span>
            {lineFacts === null ? (
              <span className="mll-head-field">
                <small>{t.work.fields.supplier}</small>
                <span className="mll-head-value">{picked.ref.supplierName}</span>
              </span>
            ) : null}
            {/* 기본 단위 · 기본 정보 줄은 적지 않는다(사용자 지시 2026-11-23 · 11-24, #1758). */}
          </>
        }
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
              {/* C-4 — 사번이 없어 잠긴 까닭은 맨 위 띠와 같은 말이다. */}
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
        {lineFacts}
        {tabs}
        {hasStatusNote ? statusNote : null}
        {/* 1100px 이하에서 스캔 안내가 서 있으면 탭 안내는 접는다(T059 · uniform.css). */}
        {isReprintTab || tab === 'VOIDED' ? (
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
        {tab === 'UNPRINTED' ? (
          <div className="mll-units">
            {/* [전체 선택] · [선택 해제]는 단추 하나 — 고른 LOT 이 있으면 해제, 없으면 이 쪽 전체 선택(사용자 2026-12-01). */}
            <PuButton
              size="sm"
              disabled={isFrozen || (checked.size === 0 && pageSelectable.length === 0)}
              onClick={() => {
                if (checked.size > 0) clearSelection();
                else selectPageLots();
              }}
            >
              {checked.size > 0 ? t.bar.clear : t.bar.selectAll}
            </PuButton>
            {/*
             * 「자재 관리 LOT 생성」은 선택 단추 오른쪽, 같은 높이(사용자 지시 2026-11-23, #1758).
             * 연 줄의 LOT 만 볼 때는 두지 않는다(사용자 2026-12-01) — 수동 LOT 은 P/O 남은 양 계산 밖이라 라벨이
             * 남고, 만든 LOT 이 이 표에 보이지도 않는다. 수량이 다르면 [수정], P/O 에 없는 라벨은 [공급사] 탭에서 만든다.
             */}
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
          </div>
        ) : null}
        {tableShown.length === 0 && !isLoadingLots && !lots.isError ? (
          renderEmpty()
        ) : (
          <LabelTable
            tab={tab}
            lots={tableShown}
            checked={checked}
            onToggle={toggle}
            isLocked={isLocked}
            showResults={isShowingResults}
            batch={batch}
            label={tp.tabs[tab]}
            fitRef={tableFitRef}
            scannedLotId={scanned?.tab === tab ? scanned.lot.lotId : null}
            defaultLotQty={pickedRow?.lotDefaults?.lotQty ?? null}
            hasMoreAfter={lotPage < Math.ceil(lotTotal / Math.max(1, lotSize))}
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
        <div className="mll-foot">
          {tab === 'UNPRINTED' && remaining > 0 ? (
            <span className="mll-foot-note">{tp.notCreatedYet(remaining)}</span>
          ) : null}
          <PuPager
            label={tp.tabs[tab]}
            total={lotTotal}
            page={lotPage}
            pages={Math.max(1, Math.ceil(lotTotal / Math.max(1, lotSize)))}
            onPage={(next) => {
              setLotPage(next);
              setScanned(null);
              setScanFound(null);
            }}
          />
        </div>
        {isLoadingLots ? (
          <div className="mll-loading" role="status">
            <b>{tab === 'UNPRINTED' ? tp.loading : tp.loadingOther}</b>
            {tab === 'UNPRINTED' ? <span>{tp.loadingHint}</span> : null}
          </div>
        ) : null}
      </PuSection>
    ));

  return (
    /*
     * ⚠ **이 화면이 최상위 랜드마크다.** POP 라우트는 관리웹 셸을 지나지 않으므로(`routes/pop`)
     * `main`을 세워 주는 바깥이 없다 — 먼저 선 POP 화면들과 같은 형태다.
     */
    <main className="pop-ui mll-screen" aria-label={t.title}>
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
        <PuCols variant="list" className={isPoFlow ? 'mll-cols3 mll-cols-po' : 'mll-cols3'}>
          {findBar}
          {isPoFlow ? poSection : leftSection}
          {isPoFlow ? lineSection : itemSection}
          {pairSection}
        </PuCols>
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
