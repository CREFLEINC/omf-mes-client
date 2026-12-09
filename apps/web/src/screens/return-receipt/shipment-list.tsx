import { Button, Chip, type Column, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { ListEmpty } from '../../patterns/list-empty';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { OneLine } from '../../patterns/po-board';
import { SHIPMENT_STATUS_CANCELLED } from './codes';
import type { ListPageSize } from './filters';
import { PageNav } from './page-nav';
import type { PageView } from './pagination';
import { formatQty, type ShipmentRow } from './types';

const t = messages.returnReceipt;

export interface ShipmentListProps {
  rows: ShipmentRow[];
  isLoading: boolean;
  error: ReactNode;
  page: PageView;
  selectedShipmentId: number | null;
  statusLookup: LookupSource;
  onSelect: (row: ShipmentRow) => void;
  /** 고른 줄을 다시 눌렀다 — 적은 값이 있으면 화면이 먼저 묻는다. */
  onUnselect: () => void;
  onChangePage: (page: number) => void;
  /** 쪽 크기 선택(10 · 20 · 50건 · #360) — 주면 「N건 ▾」를 그린다. */
  pageSizes?: readonly ListPageSize[];
  onChangePageSize?: (size: ListPageSize) => void;
}

/** 상태 표시명 — 코드값이 아직 없거나 모르는 코드면 코드를 그대로 보인다. 뜻을 지어내지 않는다. */
export const statusText = (lookup: LookupSource, code: string): string => {
  const label = lookupDisplayLabel(lookup, code);
  return label === messages.common.reference.unknown || label === '' ? code : label;
};

/** 상태 칩 — 취소만 빨강으로 가른다. 나머지는 색 없이 이름만. */
export const StatusChip = ({ lookup, code }: { lookup: LookupSource; code: string }) => (
  <Chip
    variant="status"
    status={code === SHIPMENT_STATUS_CANCELLED ? 'error' : undefined}
    size="sm"
  >
    {statusText(lookup, code)}
  </Chip>
);

const dash = t.values.notAvailable;

/**
 * 원 출하 목록 — 줄을 누르면 그 출하의 배분이 오른쪽 반품 LOT 표로 온다.
 *
 * **한 칸에 값 하나**다 — 품목은 첫 코드와 나머지 수, LOT 은 개수만 적는다(사용자 결정 2026-12-09 안 A).
 * 목록 응답에 라인이 없으면 「—」다 — 0 으로 적으면 배분이 없는 출하처럼 읽힌다.
 */
export const ShipmentList = ({
  rows,
  isLoading,
  error,
  page,
  selectedShipmentId,
  statusLookup,
  onSelect,
  onUnselect,
  onChangePage,
  pageSizes,
  onChangePageSize,
}: ShipmentListProps) => {
  const columns: Column<ShipmentRow>[] = [
    {
      key: 'shippedAt',
      align: 'center',
      header: t.fields.shippedAt,
      width: '108px',
      render: (row) => (row.shippedAtText === '' ? dash : row.shippedAtText),
    },
    { key: 'shipmentNo', header: t.fields.shipmentNo, width: '162px' },
    {
      key: 'customer',
      header: t.fields.customer,
      render: (row) => <OneLine text={row.customerName ?? dash} />,
    },
    {
      key: 'items',
      header: t.fields.items,
      width: '146px',
      render: (row) => (
        <OneLine
          text={
            row.firstItemCode === null
              ? dash
              : row.otherItemCount === 0
                ? row.firstItemCode
                : t.values.moreItems(row.firstItemCode, row.otherItemCount)
          }
        />
      ),
    },
    {
      key: 'lots',
      align: 'end',
      header: t.fields.lots,
      width: '54px',
      render: (row) => (row.lotCount === null ? dash : formatQty(row.lotCount)),
    },
    {
      key: 'shippedQty',
      align: 'end',
      header: t.fields.shippedTotal,
      width: '88px',
      render: (row) => (row.shippedQty === null ? dash : formatQty(row.shippedQty)),
    },
    {
      key: 'status',
      align: 'center',
      header: t.fields.status,
      width: '68px',
      render: (row) => <StatusChip lookup={statusLookup} code={row.statusCode} />,
    },
  ];

  if (error !== null) return <>{error}</>;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.search.loading}>
        <SkeletonText lines={4} />
      </div>
    );
  }

  return (
    <>
      <BoardTable
        label={t.panes.list}
        className="return-receipt-list"
        widthKey="omf-mes:return-receipt:columns:list"
        fit
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.shipmentId)}
        empty={
          page.isBeyondLast ? (
            <ListEmpty
              live
              title={t.search.beyondLast}
              action={
                <Button variant="outlined" size="sm" onClick={() => onChangePage(1)}>
                  {t.actions.firstPage}
                </Button>
              }
            />
          ) : (
            <ListEmpty live title={t.search.empty} description={t.search.emptyDescription} />
          )
        }
        pick={{
          columnKey: 'shipmentNo',
          label: (row) => t.actions.selectRow(row.shipmentNo),
          currentId: selectedShipmentId === null ? null : String(selectedShipmentId),
          onPick: onSelect,
          onUnpick: onUnselect,
        }}
      />
      <PageNav
        view={page}
        onChange={onChangePage}
        sizes={pageSizes}
        onChangeSize={onChangePageSize}
      />
    </>
  );
};
