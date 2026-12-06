import {
  Button,
  Chip,
  type Column,
  EmptyState,
  SkeletonText,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { FitLine } from '../../patterns/fit-line';
import { StageGroupChip } from './lot-row';
import { isOrderOverdue } from './overdue';
import { formatDate } from './period';
import { orEmpty, OrderStateCell, receiptLinesOf } from './receipt-status';
import { stageLead } from './stage';
import type { OrderSort, OrderSortKey, PurchaseOrderSummary } from './types';

const t = messages.inboundSchedule;

/** 열 키 → 서버 정렬 값. 열 키는 표 부품이 쓰고, 서버에는 정렬 값이 간다(`types.ts` `OrderSortKey`). */
const SORT_KEY_OF_COLUMN: Readonly<Record<string, OrderSortKey>> = {
  receiptStatusCode: 'overdue',
  expectedReceiptDate: 'expectedReceiptDate',
  purchaseOrderNo: 'purchaseOrderNo',
  inboundStage: 'inboundStage',
  supplierName: 'supplierName',
  orderDate: 'orderDate',
};

const columnOfSortKey = (key: OrderSortKey): string =>
  Object.entries(SORT_KEY_OF_COLUMN).find(([, value]) => value === key)?.[0] ?? key;

export interface OrderTableProps {
  rows: PurchaseOrderSummary[];
  isLoading: boolean;
  /** 조회가 실제로 나갔는가. 거짓이면 「결과가 없다」로 말하지 않는다. */
  hasQuery: boolean;
  isBeyondLast: boolean;
  today: string;
  selectedId: number | null;
  onSelect: (purchaseOrderId: number) => void;
  /** 고른 줄을 다시 누르면 고르기를 푼다. */
  onClearSelection: () => void;
  onFirstPage: () => void;
  /** 걸린 열 정렬(주소의 `sort` · `dir`). 없으면 서버 기본 순서. */
  sort: OrderSort | null;
  /** 머리칸을 누르면 — 오름 → 내림 → 해제. 화면이 주소에 싣고 첫 쪽부터 다시 조회한다. */
  onSortChange: (next: OrderSort | null) => void;
}

/**
 * 「진행」 칸 — 그 발주 LOT 들의 **가장 뒤처진** 단계 묶음 이름만(사용자 지시 2026-10-24 「카운트 하지 말고 상태만」).
 * 수와 「외 N」은 두지 않는다 — 좁은 칸에서 잘렸고, 묶음별 수는 오른쪽 발주 머리의 「진행」이 낸다.
 * LOT 이 하나도 없으면 미착수는 「입하 전」, 그 밖(모두 끝남)은 「—」.
 */
const ProgressCell = ({ row }: { row: PurchaseOrderSummary }) => {
  const lead = stageLead(row.inboundStageCounts);

  if (lead === null) {
    return row.receiptStatusCode === 'NOT_STARTED' ? (
      /* 「입하 전」도 다른 단계처럼 칩으로(사용자 지시 2026-12-06 — 글자와 칩이 섞여 있었다). */
      <Chip variant="status" status="idle" size="sm">
        {t.stage.beforeReceipt}
      </Chip>
    ) : (
      t.values.empty
    );
  }

  return <StageGroupChip group={lead.group} />;
};

/**
 * 왼쪽 표 — **P/O 묶음 한 줄**(server #762). 발주·공급사처럼 묶음 단위로 말할 수 있는 것만 둔다.
 * 품목·수량의 낱낱은 오른쪽 표가 낸다.
 *
 * **열 정렬은 서버가 한다**(사용자 지시 2026-10-24 · omf-mes-server #824 · 장부 P-116). 목록이 쪽(20건) 단위라 화면이
 * 정렬하면 보이는 쪽 안에서만 섞인다 — 머리칸을 누르면 정렬이 주소(`sort` · `dir`)에 실리고 서버 질의 `sort=열,방향` 으로
 * 첫 쪽부터 다시 받는다. 표 부품은 제어 정렬이라 받은 순서대로 그린다.
 *
 * 공급사 코드·남은 수량은 두지 않는다 — 오른쪽 발주 상세가 낸다(사용자 지시 2026-10-21).
 *
 * 아래는 기본 폭이다 — 머리칸 오른쪽 끝을 끌어 바꿀 수 있다(`patterns/column-resize.tsx`).
 *
 * | 열 | 폭 | 근거 |
 * | --- | ---: | --- |
 * | 상태 | 64px | 칩 「지연」·「정상」 36px + 여백(끝난 발주는 「—」) |
 * | 납기 | 104px | `YYYY.MM.DD` 75px + 여백 |
 * | **공급사명** | **미지정 · 적어도 176px** | 납기 바로 뒤(사용자 지시 2026-12-06). 남는 폭을 흡수한다. 넘치면 글자를 줄인다(`FitLine`) |
 * | 발주번호 | 120px | 10자 ASCII 80px + 여백. 이 칸이 고르는 단추다 |
 * | 진행 | 132px · 서버가 묶음 수를 실을 때만 | 칩 「라벨 발행 대기」(가장 긴 이름) + 여백. 가장 뒤처진 단계 이름 하나만 — 수는 오른쪽 머리가 낸다 |
 * | 입하 | 80px | 입하 품목 수 / 전체 품목 수 「99 / 99」 + 여백 |
 * | 발주일 | 104px | `YYYY.MM.DD` + 여백 |
 * | 합 | 552px + 흡수 | `.po-board-orders` 최소 폭 `45.5rem`(728px) |
 */
export const OrderTable = ({
  rows,
  isLoading,
  hasQuery,
  isBeyondLast,
  today,
  selectedId,
  onSelect,
  onClearSelection,
  onFirstPage,
  sort,
  onSortChange,
}: OrderTableProps) => {
  const columns: Column<PurchaseOrderSummary>[] = [
    {
      key: 'receiptStatusCode',
      sortable: true,
      header: t.table.receiptStatus,
      align: 'center',
      width: '72px',
      render: (row) => (
        <OrderStateCell code={row.receiptStatusCode} overdue={isOrderOverdue(row, today)} />
      ),
    },
    {
      key: 'expectedReceiptDate',
      sortable: true,
      header: t.table.expectedReceiptDate,
      align: 'center',
      width: '100px',
      render: (row) =>
        row.expectedReceiptDate == null ? t.values.noDueDate : formatDate(row.expectedReceiptDate),
    },
    /* 공급사명은 납기 바로 뒤(사용자 지시 2026-12-06). */
    {
      key: 'supplierName',
      sortable: true,
      header: t.table.supplierName,
      /* 넘치면 글자를 줄여 한 줄에 다 보인다(사용자 지시 2026-12-06 — 접히지 않게). */
      render: (row) => <FitLine text={orEmpty(row.supplierName)} />,
    },
    {
      key: 'purchaseOrderNo',
      sortable: true,
      header: t.table.purchaseOrderNo,
      width: '104px',
      /* 고르는 단추 자리(`BoardTable` 의 `pick`). 고른 줄은 `aria-current` 로 알리고 줄 배경이 따라간다(app.css). */
      render: (row) => row.purchaseOrderNo,
    },
    /* 「진행」은 발주번호 바로 뒤 — 가로로 넘기지 않아도 보인다. */
    {
      key: 'inboundStage',
      sortable: true,
      header: t.table.progress,
      align: 'center',
      width: '96px',
      render: (row) => <ProgressCell row={row} />,
    },
    /*
     * 입하 — 입하 품목 수 / 전체 품목 수(사용자 지시 2026-12-06 — 수량이 아니라 품목 수).
     * 서버에 이 값의 정렬이 없어 정렬하지 않는다(서버의 `openLineCount` 정렬은 남은 라인 수라 뜻이 다르다).
     */
    {
      key: 'receivedLineCount',
      header: t.table.receiptLines,
      width: '80px',
      align: 'end',
      render: (row) => receiptLinesOf(row),
    },
    {
      key: 'orderDate',
      sortable: true,
      header: t.table.orderDate,
      align: 'center',
      width: '100px',
      render: (row) => formatDate(row.orderDate),
    },
  ];

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading.list}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  /** 조회 전 → 범위 밖 쪽 → 결과 없음 순서로 하나만 낸다. 셋은 사용자가 할 조치가 서로 다르다. */
  const emptySlot = (): ReactNode => {
    if (!hasQuery) {
      return (
        <EmptyState
          size="sm"
          title={t.empty.notQueriedTitle}
          description={t.empty.notQueriedDescription}
        />
      );
    }

    if (isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.beyondLastTitle}
          description={t.empty.beyondLastDescription}
          action={
            <Button variant="outlined" onClick={onFirstPage}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    return (
      <EmptyState
        size="sm"
        live
        title={t.empty.noResultTitle}
        description={t.empty.noResultDescription}
      />
    );
  };

  return (
    /* **줄 어디를 눌러도 고른다**(사용자 지시 2026-10-21) — 발주번호 칸이 고르는 단추다(`BoardTable` 의 `pick`). */
    <BoardTable
      label={t.panes.orders}
      className="po-board-orders"
      /* `:v3` — 「입하」 칸을 품목 수로 바꿔 폭을 줄였다(사용자 지시 2026-12-06). 앞서 끌어 둔 폭을 버린다. */
      widthKey="omf-mes:inbound-schedule:columns:orders:v3"
      /*
       * 공급사명 칸이 적어도 176px 이 되는 폭 — 다른 열 기본 폭 합 552px + 176px(사용자 지시 2026-12-06). 공급사명은 남는
       * 폭을 받는 열이라 창을 좁히면 80px 안팎까지 줄어 이름이 잘렸다. 창이 이보다 좁으면 표를 가로로 넘긴다.
       */
      minWidth="45.5rem"
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.purchaseOrderId)}
      pick={{
        columnKey: 'purchaseOrderNo',
        label: (row) => t.actions.selectOrder(row.purchaseOrderNo),
        currentId: selectedId === null ? null : String(selectedId),
        onPick: (row) => {
          onSelect(row.purchaseOrderId);
        },
        onUnpick: onClearSelection,
      }}
      sort={sort === null ? null : { key: columnOfSortKey(sort.key), direction: sort.direction }}
      onSortChange={(next: SortState | null) => {
        const key = next === null ? undefined : SORT_KEY_OF_COLUMN[next.key];

        onSortChange(
          next === null || key === undefined ? null : { key, direction: next.direction },
        );
      }}
      empty={emptySlot()}
    />
  );
};
