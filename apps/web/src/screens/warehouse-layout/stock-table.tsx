import { EmptyState, Table, type Column } from '@crefle/web-ui';
import { useState } from 'react';

import { PageNav } from '../../patterns/page-nav';
import { messages } from '@omf-mes/i18n';

import { describeReference, toReference, type ReferenceSource } from '../stock-status/lookups';
import type { LocationStockRow } from './location-stock';

const t = messages.warehouseLayout;

export interface StockTableProps {
  /** 표 이름 — 「〈위치 코드〉 재고」. 머리 글과 같다. */
  label: string;
  rows: LocationStockRow[];
  /** 단위 목록 — 재고 현황(W-01-07)과 같은 풀이(`useUomOptions`). */
  uomLookup: ReferenceSource;
  /** 품질 상태 코드 → 이름. */
  qualityStatusName: (code: string) => string;
}

/**
 * 고른 위치(와 하위 위치)의 재고 표(피처 006 FR-013 · R-8) — 위치 · 품목(코드 · 이름) · LOT · 현재고(수량 · 단위) · 품질 상태.
 *
 * ⭐ **줄을 더하지 않는다.** 같은 품목 · LOT 이 여러 셀에 있으면 셀마다 한 줄이고, 위치 칸이 어느 셀로 가야 하는지 알린다.
 * ⭐ **수량 · 단위는 재고 현황과 같게 보인다** — 수량은 받은 값 그대로, 단위는 같은 풀이(`stock-status/lookups`). 같은 값이
 * 두 화면에서 다르게 읽히지 않게(SC-007).
 */
/** 재고 표 한 쪽 줄 수(성능 점검 중-4) — 구역을 고르면 재고가 수천 줄이다. */
const STOCK_PAGE_SIZE = 50;

export const StockTable = ({ label, rows, uomLookup, qualityStatusName }: StockTableProps) => {
  /* 다른 위치를 고르면(줄이 바뀌면) 첫 쪽. */
  const [paging, setPaging] = useState({ rows, page: 1 });
  if (paging.rows !== rows) setPaging({ rows, page: 1 });
  const totalPages = Math.max(1, Math.ceil(rows.length / STOCK_PAGE_SIZE));
  const page = Math.min(paging.rows === rows ? paging.page : 1, totalPages);
  const pageRows =
    rows.length <= STOCK_PAGE_SIZE
      ? rows
      : rows.slice((page - 1) * STOCK_PAGE_SIZE, page * STOCK_PAGE_SIZE);

  const columns: Column<LocationStockRow>[] = [
    {
      key: 'location',
      header: t.stock.location,
      width: '9.5rem',
      render: (row) => row.locationCode,
    },
    {
      key: 'item',
      header: t.stock.itemCode,
      render: (row) => <span className="layout-stock-code">{row.itemCode}</span>,
    },
    {
      key: 'itemName',
      header: t.stock.itemName,
      render: (row) => <span className="layout-stock-item-name">{row.itemName}</span>,
    },
    {
      key: 'lot',
      header: t.stock.lot,
      width: '10rem',
      render: (row) => row.lotNo ?? messages.common.reference.empty,
    },
    {
      key: 'onHand',
      header: t.stock.onHand,
      align: 'end',
      width: '7rem',
      render: (row) =>
        `${String(row.onHandQty)} ${describeReference(toReference(uomLookup, row.uomId))}`,
    },
    {
      key: 'quality',
      header: t.stock.qualityStatus,
      align: 'center',
      width: '7rem',
      render: (row) =>
        row.qualityStatusCode === null
          ? messages.common.reference.empty
          : qualityStatusName(row.qualityStatusCode),
    },
  ];

  /*
   * ⭐ 가로 스크롤 감싸개 안에 둔다 — 조회 화면 오른쪽 구획은 좁아(1280 폭 · 목록 펼침) 칸을 줄이면 코드가 한 글자씩 깨진다.
   * 칸은 줄바꿈하지 않고, 넘치면 표만 옆으로 민다(시안 W-CO-08 재고 표와 같다).
   */
  return (
    <>
      <div className="layout-stock-scroll">
        <Table
          aria-label={label}
          className="layout-stock-table"
          density="compact"
          columns={columns}
          rows={pageRows}
          getRowId={(row) => row.key}
          empty={<EmptyState size="sm" title={t.stock.empty} />}
        />
      </div>
      {/* 쪽 이동은 가로로 미는 감싸개 밖에 — 표와 함께 밀리지 않게. */}
      {rows.length > STOCK_PAGE_SIZE && (
        <PageNav
          meta={{ page, size: STOCK_PAGE_SIZE, total: rows.length }}
          onChangePage={(next) => setPaging({ rows, page: next })}
        />
      )}
    </>
  );
};
