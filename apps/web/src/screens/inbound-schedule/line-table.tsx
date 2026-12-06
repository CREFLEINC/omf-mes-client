import { Button, type Column, EmptyState, SkeletonText, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

import { BoardTable } from '../../patterns/board-table';
import type { ExcessEntry } from './excess-entry';
import { lineExcessesOf } from './excess-match';
import type { UnallocatedLine } from './excess-types';
import {
  inboundLotShareText,
  LotDetailCell,
  LotNoCell,
  LotPlaceCell,
  StageChip,
  StageGroupChip,
  TreeGuide,
  TreeToggle,
} from './lot-row';
import { shortLotNos } from './lot-short-no';
import { formatDate } from './period';
import { formatQty, OneLine, orEmpty, ReceiptStatusCell } from './receipt-status';
import {
  inboundLotShares,
  lineTableRowId,
  linesWithLots,
  lotRowQtyOf,
  presentGroups,
  toLineTableRows,
  type LineTableRow,
} from './stage';
import { sortRows, type SortAccessors } from './table-sort';
import type { InboundLotProgress, InboundScheduleLine, PurchaseOrderSummary } from './types';

const t = messages.inboundSchedule;

export interface LineTableProps {
  /** 고른 발주. 없으면 「왼쪽에서 고르세요」. */
  order: PurchaseOrderSummary | null;
  rows: InboundScheduleLine[];
  isLoading: boolean;
  storageLocationNameOf: (code: string | null) => string;
  /** 품목 조건으로 찾았으면 그 품목. 그 라인을 강조한다. */
  matchedItemId: number | null;
  /**
   * 라인마다 연결할 수 있는 초과분(`excess-match.ts`). 비었으면 「초과분」 열을 세우지 않는다 —
   * 드문 일이라 늘 칸을 먹지 않는다(사용자 지시 2026-10-21 「자주 쓰지 않는 일은 눈에 띄지 않게」).
   */
  lineExcesses?: ReadonlyMap<number, readonly UnallocatedLine[]>;
  /** 초과분 연결 창을 그 초과분·라인을 고른 채로 연다. */
  onOpenExcess?: (entry: Partial<ExcessEntry>) => void;
  /**
   * 라인별 LOT 진행(`stage.ts` `progressByLine`). **`undefined` 면 앞선 서버거나 조회 전**이라
   * 라인만 선다 — 접기 손잡이·「다음 할 일」 열도 없다. 빈 Map 은 「LOT 이 없다」다.
   */
  lots?: ReadonlyMap<number, InboundLotProgress[]>;
  /** 진행 조회가 실패했다(404·403 은 아님) — 라인은 그대로 두고 한 줄로 알린다. */
  progressFailed?: boolean;
  /** 표 위에 나타나는 한 줄(입고 결과 · 실패 알림). */
  notice?: ReactNode;
  /** W-01-16 입하/입고 작업 기록을 열 수 있는가 — 거짓이면 LOT 줄의 매칭 조정 안내가 글만 된다(005). */
  canOpenWorkRecord?: boolean;
}

const NO_LINE_EXCESSES: ReadonlyMap<number, readonly UnallocatedLine[]> = new Map();

/**
 * LOT 줄의 품목명 · 발주 수량 두 칸을 **한 칸으로 합친다** — 패키징 · 입하일 · 매칭 조정이 선다(사용자 결정 2026-12-01 · 정리안 B).
 * LOT 번호는 끝 번호로 줄여 품목코드 칸에 따로 선다. 전에는 No. ~ 발주 수량 네 칸을 합쳐 번호 전체와 근거 글을 이어 적었는데
 * (2026-10-24), 글이 길어 표가 창보다 넓어지고 뒤쪽 칸(입하 수량 · 창고)이 화면 밖으로 밀렸다.
 * 표 부품은 본문 칸 병합을 모른다 — 그린 뒤에 LOT 줄 첫 칸에 `colSpan` 을 걸고 나머지를 감춘다(감춘 칸은 표 격자에서
 * 자리를 차지하지 않는다). 줄 열쇠가 라인과 LOT 로 갈려 한 줄 요소가 다른 종류로 바뀌지 않는다. 접기 · 정렬로 줄이 새로
 * 생기므로 그릴 때마다 다시 건다(줄 200개 안팎 — 가볍다).
 */
const useMergedLotCells = (
  boxRef: RefObject<HTMLDivElement | null>,
  first: number,
  last: number,
): void => {
  useLayoutEffect(() => {
    const box = boxRef.current;

    if (box === null || first < 0 || last <= first) return;

    for (const row of box.querySelectorAll<HTMLTableRowElement>('tbody tr')) {
      const isLot = row.querySelector('[data-lot-row]') !== null;
      const head = row.cells.item(first);

      if (head === null) continue;

      head.colSpan = isLot ? last - first + 1 : 1;

      for (let index = first + 1; index <= last; index += 1) {
        const cell = row.cells.item(index);

        if (cell !== null) cell.hidden = isLot;
      }
    }
  });
};

/** 「상태」 열의 정렬 순서 — 입하 흐름 순서(미착수 → 부분 입하 → 입하 완료 → 취소). 모르는 코드는 맨 뒤. */
const RECEIPT_STATUS_ORDER: Readonly<Record<string, number>> = {
  NOT_STARTED: 0,
  PARTIAL: 1,
  COMPLETED: 2,
  CANCELLED: 3,
};

/**
 * 정렬할 수 있는 열과 그 비교 값 — **발주 라인으로 정렬한다**(LOT 줄은 제 라인을 따라가고, 한 라인 안은 입하 순 그대로).
 * 계층 열(접기 손잡이)과 「초과분」 열(단추 칸)은 정렬하지 않는다.
 */
const lineSortAccessors = (
  storageLocationNameOf: (code: string | null) => string,
): SortAccessors<InboundScheduleLine> => ({
  receiptStatusCode: (line) => RECEIPT_STATUS_ORDER[line.receiptStatusCode] ?? null,
  lineNo: (line) => line.lineNo,
  itemCode: (line) => line.itemCode,
  itemName: (line) => line.itemName,
  orderedQty: (line) => line.orderedQty,
  receivedQty: (line) => line.receivedQty,
  remainingQty: (line) => line.remainingQty,
  uomCode: (line) => line.uomCode,
  erpStorageLocationCode: (line) =>
    line.erpStorageLocationCode === null
      ? null
      : storageLocationNameOf(line.erpStorageLocationCode),
});
const NO_COLLAPSED: ReadonlySet<number> = new Set();

const te = messages.inboundSchedule.excess;

/**
 * 「초과분」 칸 — 이 줄에 연결할 수 있는 초과분이 있으면 「500 연결」(여럿이면 「2건 연결」).
 * 누르면 연결 창이 그 초과분과 이 줄을 고른 채로 열린다 — 사람은 「연결」만 누른다.
 */
const ExcessCell = ({
  row,
  excesses,
  onOpen,
}: {
  row: InboundScheduleLine;
  excesses: readonly UnallocatedLine[];
  onOpen: (entry: Partial<ExcessEntry>) => void;
}) => {
  const first = excesses[0];
  if (first === undefined) return null;
  const qty =
    excesses.length === 1
      ? `${formatQty(first.unallocatedQty)} ${first.uomCode}`
      : `${String(excesses.length)}건`;

  return (
    <Button
      variant="outlined"
      size="sm"
      aria-label={te.lineLinkableLabel(row.lineNo, qty)}
      onClick={() => {
        onOpen({
          inboundReceiptLineId: excesses.length === 1 ? first.inboundReceiptLineId : null,
          purchaseOrderLineId: row.purchaseOrderLineId,
        });
      }}
    >
      {te.lineLinkable(qty)}
    </Button>
  );
};

/** 발주 머리의 「진행」 — 수가 있는 묶음을 흐름 순서로. LOT 이 없으면 미착수는 「입하 전」, 아니면 「—」. */
const OrderProgress = ({ order }: { order: PurchaseOrderSummary }) => {
  const groups = presentGroups(order.inboundStageCounts);

  if (groups.length === 0) {
    return (
      <div>
        <dt>{t.table.progress}</dt>
        <dd>
          {order.receiptStatusCode === 'NOT_STARTED' ? t.stage.beforeReceipt : t.values.empty}
        </dd>
      </div>
    );
  }

  return (
    <div>
      <dt>{t.table.progress}</dt>
      <dd>
        <span className="po-board-progress">
          {groups.map((group) => (
            <StageGroupChip key={group} group={group} count={order.inboundStageCounts[group]} />
          ))}
        </span>
      </dd>
    </div>
  );
};

/**
 * 오른쪽 표 — **고른 P/O 의 라인 전부**(다 들어온 것·취소된 것 포함 — 상태 칸이 가른다).
 * 이름 칸이 라인에 함께 와(server #762) 품목·단위를 따로 부르지 않는다.
 *
 * **라인 아래에 LOT 줄이 딸린다**(사용자 지시 2026-10-22 · 입고 관리). 서버가 진행 자료를 주면(`lots`) 라인마다 그 라인에서
 * 나온 LOT 이 한 단 낮은 줄로 서고, 첫 칸의 안내선이 계층을 보인다. 라인의 손잡이가 그 라인의 LOT 을, 머리칸의 손잡이가
 * 전부를 접고 편다. 접힘은 이 부품의 상태다 — 발주가 바뀌면 다 펼친 채로 돌아간다(주소에 싣지 않는다 — 접을 때마다 뒤로가기
 * 기록이 늘어서는 안 된다).
 *
 * 「입하 등록」은 **표 위에 한 번만** 둔다 — 발주 단위의 일이라 줄마다 되풀이할 까닭이 없다.
 *
 * 아래는 기본 폭이다 — 머리칸 오른쪽 끝을 끌어 바꿀 수 있다(`patterns/column-resize.tsx`).
 *
 * | 열 | 폭 | 근거 |
 * | --- | ---: | --- |
 * | 계층 | 48px · 진행 자료가 있을 때만 | 접기 손잡이 24px + 여백. LOT 줄은 안내선. 머리칸은 「LOT 모두 접기」 |
 * | 상태 | 92px | 칩 「부분 입하」 64px + 여백. LOT 줄은 단계 칩 — 가장 긴 「라벨 발행 대기」(79px)가 칸 안쪽 여백까지 써서 다 보인다. 지연 칩은 두지 않는다(아래 상태 열 주석) |
 * | 라인 | 48px | 세 자리 + 여백. LOT 줄은 빈 칸 |
 * | 품목코드 | 136px | 12자 ASCII(「AD0303-00037」) + 여백 — 120px 에서는 12자 코드가 잘렸다. **LOT 줄은 LOT 끝 번호**(「…0001」 · 겹치면 날짜를 앞에 「…261130\|0001」) — 커서를 두면 번호 전체 |
 * | **품목명** | **미지정** | 남는 폭을 흡수한다. 넘치면 말줄임. **LOT 줄은 발주 수량 칸까지 두 칸을 합쳐** 패키징 · 입하일 · 매칭 조정을 줄마다 같은 자리에 낸다 |
 * | 발주·입하·남은 수량 | 88px × 3 | 천 단위 7자 + 여백. LOT 줄은 입하 수량만 |
 * | 단위 | 56px | 코드 3자 + 여백 |
 * | 창고 | 184px | 「VICT 자재창고_…」 같은 긴 이름 + 여백. 넘치면 말줄임(전체는 마우스를 올리면). **LOT 줄은 적치된 위치, 아직 없으면 다음 할 일**(「PDA에서 적치」) · 보류 사유 · 「불량」 칩 — 열을 하나 더 세우면 1920 폭에서 품목명 칸이 사라진다 |
 * | 합 | 780px + 흡수 (진행 자료가 있으면 828px) | `.po-board-lines` 최소 폭은 `max(48rem + 늘린 폭, 고정 폭 합 + 품목명 칸 몫 14rem)` |
 */
export const LineTable = ({
  order,
  rows,
  isLoading,
  storageLocationNameOf,
  matchedItemId,
  lineExcesses = NO_LINE_EXCESSES,
  onOpenExcess,
  lots,
  progressFailed = false,
  notice,
  canOpenWorkRecord = false,
}: LineTableProps) => {
  const isTree = lots !== undefined;

  /**
   * 열 정렬 — 머리칸을 누를 때마다 오름 → 내림 → 해제. 이 부품의 상태다(주소에 싣지 않는다 — 누를 때마다 뒤로가기
   * 기록이 늘어서는 안 된다). 발주를 바꿔도 남는다 — 같은 기준으로 여러 발주를 훑어보는 일이 많다.
   */
  const [sort, setSort] = useState<SortState | null>(null);

  /** 접은 라인(라인 번호). 발주가 바뀌면 비운다 — 앞 발주의 접힘이 다음 발주에 남지 않는다. */
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(NO_COLLAPSED);
  const orderId = order?.purchaseOrderId ?? null;

  useEffect(() => {
    setCollapsed(NO_COLLAPSED);
  }, [orderId]);

  const withLots = linesWithLots(rows, lots);
  const isAllCollapsed = withLots.length > 0 && withLots.every((id) => collapsed.has(id));

  const toggleAll = (): void => {
    setCollapsed(isAllCollapsed ? NO_COLLAPSED : new Set(withLots));
  };

  const toggleLine = (purchaseOrderLineId: number): void => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(purchaseOrderLineId)) next.delete(purchaseOrderLineId);
      else next.add(purchaseOrderLineId);

      return next;
    });
  };

  const sortedLines = sortRows(rows, sort, lineSortAccessors(storageLocationNameOf));
  const tableRows = toLineTableRows(sortedLines, lots, collapsed);

  /** LOT 번호 → 끝 번호. **라인마다** 따로 줄인다 — 한 라인 안에서만 서로 갈리면 된다(`lot-short-no.ts`). */
  const shortNos = useMemo(() => {
    const all = new Map<string, string>();

    for (const own of lots?.values() ?? []) {
      const lotNos = own.flatMap((lot) => (lot.lotNo === null ? [] : [lot.lotNo]));

      for (const [lotNo, short] of shortLotNos(lotNos)) all.set(lotNo, short);
    }

    return all;
  }, [lots]);

  const columns: Column<LineTableRow>[] = [
    /*
     * 계층 열 — 라인의 접기 손잡이와 LOT 줄의 안내선(사이드바 묶음과 같은 모양). 머리칸에는 「LOT 모두 접기」 손잡이가 선다.
     * 상태 열과 나눴다 — 머리칸이 정렬 단추가 되면 그 안에 손잡이(단추)를 둘 수 없다(사용자 지시 2026-10-24 상태 열 정렬).
     * 진행 자료가 없으면(앞선 서버) 이 열이 없다.
     */
    ...(isTree
      ? [
          {
            key: 'tree',
            header:
              withLots.length > 0 ? (
                <TreeToggle
                  isExpanded={!isAllCollapsed}
                  label={isAllCollapsed ? t.actions.expandAll : t.actions.collapseAll}
                  onToggle={toggleAll}
                />
              ) : null,
            width: '48px',
            render: (row: LineTableRow) =>
              row.kind === 'lot' ? (
                <TreeGuide isLast={row.isLast} />
              ) : row.lots.length > 0 ? (
                <TreeToggle
                  isExpanded={row.isExpanded}
                  label={
                    row.isExpanded
                      ? t.actions.collapseLine(row.line.lineNo)
                      : t.actions.expandLine(row.line.lineNo)
                  }
                  onToggle={() => {
                    toggleLine(row.line.purchaseOrderLineId);
                  }}
                />
              ) : (
                <span className="po-board-tree-spacer" aria-hidden="true" />
              ),
          } satisfies Column<LineTableRow>,
        ]
      : []),
    {
      key: 'receiptStatusCode',
      sortable: true,
      header: t.table.receiptStatus,
      align: 'center',
      width: '88px',
      /*
       * **지연 칩을 두지 않는다.** 납기는 발주 헤더의 값이라 한 발주의 라인은 모두 같이 늦다 — 줄마다
       * 되풀이하면 뜻 없이 칸만 먹는다. 지연은 왼쪽 표의 발주 줄이 말한다.
       */
      render: (row) =>
        row.kind === 'lot' ? (
          /* 칩을 줄 상자로 감싼다 — 칸에 바로 두면 몇 px 넘칠 때 칸의 말줄임 점이 칩 뒤에 붙는다. */
          <span className="po-board-tree-cell">
            <StageChip code={row.lot.stageCode} />
          </span>
        ) : (
          <span className="po-board-tree-cell">
            <ReceiptStatusCell code={row.line.receiptStatusCode} overdue={false} />
            {/* 품목으로 찾은 라인 표식 — 줄 배경이 따라간다(app.css `tr:has([data-matched])`). */}
            {matchedItemId === row.line.itemId && (
              <span className="erp-data-table-caption" data-matched="true">
                {t.values.matchedLine}
              </span>
            )}
          </span>
        ),
    },
    {
      key: 'lineNo',
      sortable: true,
      header: t.table.lineNo,
      width: '64px',
      align: 'end',
      render: (row) => (row.kind === 'line' ? row.line.lineNo : ''),
    },
    {
      key: 'itemCode',
      sortable: true,
      header: t.table.itemCode,
      width: '112px',
      /* LOT 줄은 LOT 끝 번호 — 앞 칸(품목코드 · 수량 · 공급사)은 바로 위 라인 줄과 발주 머리에 있다. */
      render: (row) =>
        row.kind === 'line' ? (
          orEmpty(row.line.itemCode)
        ) : (
          <LotNoCell
            lot={row.lot}
            shortNo={row.lot.lotNo === null ? undefined : shortNos.get(row.lot.lotNo)}
          />
        ),
    },
    {
      key: 'itemName',
      sortable: true,
      header: t.table.itemName,
      /*
       * 005 FR-035 — 라인에 입하 LOT 마다 몫 「{IL} · 매칭 {수량} {단위}」(마감한 입하 LOT) · 「{IL} · 입하 중」(마감 전 —
       * 배정이 없어 LOT 줄이 없다)을 품목명 **옆** 같은 줄에 옅게 낸다(사용자 지시 2026-11-18 「가능하면 한 줄로」 — 전에는
       * 품목명 아래 줄). 칸이 모자라면 몫 글이 먼저 줄어든다.
       * LOT 줄은 이 칸과 발주 수량 칸을 합쳐(`useMergedLotCells`) 패키징 · 입하일 · 매칭 조정을 낸다.
       */
      render: (row) => {
        if (row.kind !== 'line') {
          return <LotDetailCell lot={row.lot} canOpenWorkRecord={canOpenWorkRecord} />;
        }

        const shares = inboundLotShares(row.line, row.lots);
        const sharesText = shares.map(inboundLotShareText).join(t.lot.shareSeparator);

        return (
          <span className="po-board-name-line">
            <OneLine text={orEmpty(row.line.itemName)} />
            {shares.length > 0 && (
              <span className="po-board-one-line po-board-lot-meta" title={sharesText}>
                {sharesText}
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: 'orderedQty',
      sortable: true,
      header: t.table.orderedQty,
      width: '100px',
      align: 'end',
      render: (row) => (row.kind === 'line' ? formatQty(row.line.orderedQty) : ''),
    },
    {
      key: 'receivedQty',
      sortable: true,
      header: t.table.receivedQty,
      width: '100px',
      align: 'end',
      /*
       * LOT 줄은 이전 데이터면 이 발주로 온 몫(줄 전체는 근거 칸에 따로), 새 흐름이면 그 자재 관리 LOT 수량이다 — 입하 LOT 배정 몫은
       * 품목명 아래 줄이 보인다(G2 M2).
       */
      render: (row) =>
        row.kind === 'lot' ? formatQty(lotRowQtyOf(row.lot)) : formatQty(row.line.receivedQty),
    },
    {
      key: 'remainingQty',
      sortable: true,
      header: t.table.remainingQty,
      width: '100px',
      align: 'end',
      render: (row) => (row.kind === 'line' ? formatQty(row.line.remainingQty) : ''),
    },
    /* 「초과분」은 수량 바로 뒤 — 표가 넓어 끝에 두면 가로 스크롤 밖으로 밀린다. */
    ...(lineExcesses.size > 0 && onOpenExcess !== undefined
      ? [
          {
            key: 'excess',
            header: te.lineColumn,
            align: 'center',
            width: '120px',
            render: (row: LineTableRow) =>
              row.kind === 'line' ? (
                <ExcessCell
                  row={row.line}
                  excesses={lineExcessesOf(lineExcesses, row.line.purchaseOrderLineId)}
                  onOpen={onOpenExcess}
                />
              ) : null,
          } satisfies Column<LineTableRow>,
        ]
      : []),
    {
      key: 'uomCode',
      sortable: true,
      header: t.table.uom,
      width: '64px',
      render: (row) => (row.kind === 'line' ? orEmpty(row.line.uomCode) : row.lot.uomCode),
    },
    {
      key: 'erpStorageLocationCode',
      sortable: true,
      header: t.table.storageLocation,
      width: '240px',
      /* LOT 줄 — 자리가 있으면(적치·임시 적치) 그 위치, 없으면 다음 할 일(서버가 정한 것만 · C-17) · 보류 사유 · 「불량」 칩. */
      render: (row) =>
        row.kind === 'line' ? (
          <OneLine text={storageLocationNameOf(row.line.erpStorageLocationCode)} />
        ) : (
          <LotPlaceCell lot={row.lot} />
        ),
    },
  ];
  const tableBoxRef = useRef<HTMLDivElement>(null);

  useMergedLotCells(
    tableBoxRef,
    columns.findIndex((column) => column.key === 'itemName'),
    columns.findIndex((column) => column.key === 'orderedQty'),
  );

  if (order === null) {
    return (
      <EmptyState size="sm" title={t.empty.noOrderTitle} description={t.empty.noOrderDescription} />
    );
  }

  return (
    <>
      {/*
       * 발주 머리(사용자 지시 2026-10-21 — 「밋밋하다」). 이름표 + 값의 칸을 구분선으로 나눠 세운다.
       * 발주번호도 다른 값과 같은 글자다 — 상태는 왼쪽 표가 말한다.
       */}
      <header className="po-board-order-head">
        <div className="po-board-order-title">
          <span className="po-board-order-eyebrow">{t.detail.purchaseOrderNo}</span>
          <span className="po-board-order-no">{order.purchaseOrderNo}</span>
        </div>
        <dl className="po-board-order-facts">
          <div>
            <dt>{t.detail.supplierCode}</dt>
            <dd>{orEmpty(order.supplierCode)}</dd>
          </div>
          <div>
            <dt>{t.detail.supplierName}</dt>
            <dd>{orEmpty(order.supplierName)}</dd>
          </div>
          <div>
            <dt>{t.detail.expectedReceiptDate}</dt>
            <dd>
              {order.expectedReceiptDate == null
                ? t.values.noDueDate
                : formatDate(order.expectedReceiptDate)}
            </dd>
          </div>
          <div>
            <dt>{t.detail.orderDate}</dt>
            <dd>{formatDate(order.orderDate)}</dd>
          </div>
          <div>
            <dt>{t.table.openLines}</dt>
            <dd>
              {typeof order.openLineCount === 'number' && typeof order.lineCount === 'number'
                ? t.values.lineRatio(order.openLineCount, order.lineCount)
                : t.values.empty}
            </dd>
          </div>
          <OrderProgress order={order} />
        </dl>
      </header>

      {isLoading ? (
        <div role="status" aria-label={t.loading.lines}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <>
          {notice}
          {progressFailed && (
            <p className="field-note" role="status">
              {t.lot.loadFailed}
            </p>
          )}
          <BoardTable
            label={t.panes.lines}
            className="po-board-lines"
            /*
             * `:v2` — LOT 줄 짜임이 바뀌어(2026-12-01 · 정리안 B) 앞 짜임에 맞춰 끌어 둔 폭을 버린다. 긴 LOT 줄을 보려고
             * 발주 수량 칸 등을 넓혀 둔 값이 남으면 표가 창보다 넓어 뒤쪽 칸이 화면 밖으로 밀린 채로 남는다.
             * `:v3` — 열 폭을 값 길이에 맞춰 다시 잡아(사용자 지시 2026-12-06) 앞서 끌어 둔 폭을 버린다.
             */
            widthKey="omf-mes:inbound-schedule:columns:lines:v3"
            boxRef={tableBoxRef}
            columns={columns}
            rows={tableRows}
            getRowId={lineTableRowId}
            /* 제어 정렬 — 부품은 받은 순서대로 그린다. 정렬은 위에서 라인 단위로 마쳤다(LOT 줄이 제 라인을 따라간다). */
            sort={sort}
            onSortChange={setSort}
            empty={<EmptyState size="sm" title={t.empty.noLinesTitle} />}
          />
        </>
      )}
    </>
  );
};
