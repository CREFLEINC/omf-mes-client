import { Chip, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import type { StockCodeNames } from './code-names';
import { qualityTone } from './code-tone';
import { DetailBlock, InfoTable } from './detail-block';
import { usePendingDecisions, type PendingDecision } from './lot-disposition-actions';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { useAllBalances } from './queries';
import type { BalanceView } from './types';

const t = messages.stockStatus;

export interface RowDetailPaneProps {
  row: BalanceView;
  warehouseId: number;
  scope: StockScope;
  itemCode: string;
  itemName: string;
  /** 위치별 줄이면 그 위치 이름, 품목별 줄이면 `null`. */
  locationName: string | null;
  uomLookup: ReferenceSource;
  codeNames: StockCodeNames;
  /** 블라인드 실사를 고른 동안 수량을 가린다(omf-all-around#393 · 명세 2장). */
  hideQuantities?: boolean;
  /** 제목 줄 오른쪽 일 단추 — [실사 입력] · [재고 조정] · [재등록] · [폐기 요청](사용자 지시 2026-12-03). */
  actions?: ReactNode;
  /** 재고 정보 표 바로 아래 「실사 입력」 구획(열었을 때만). */
  countInput?: ReactNode;
}

/**
 * 품목별 · 위치별에서 고른 줄의 상세(omf-all-around#375 · 사용자 지시 2026-12-02 「LOT별처럼 동작」).
 * 한 줄이 여러 LOT 의 합이라 LOT 상세 대신 **그 줄에 든 LOT** 과 **처리 대기 판정**을 보인다. 맨 위 일 단추는 화면이 넘긴다
 * ([실사 입력] · [재고 조정] · [재등록] · [폐기 요청] · 사용자 지시 2026-12-03).
 */
export const RowDetailPane = ({
  row,
  warehouseId,
  scope,
  itemCode,
  itemName,
  locationName,
  uomLookup,
  codeNames,
  hideQuantities = false,
  actions,
  countInput,
}: RowDetailPaneProps) => {
  /* 수량 옆 단위 — 실사 입력 표와 같이 「500 EA」, 단위를 모르면 수량만(사용자 지시 · omf-all-around#405). */
  const withUom = (value: number, uomId: number | null): string => {
    const ref = toReference(uomLookup, uomId);

    return ref.kind === 'named' ? `${String(value)} ${ref.label}` : String(value);
  };
  /* 블라인드 실사 중에는 수량 대신 「블라인드」 표식(LOT 정보 초기 수량과 같다 · 사용자 지시 2026-12-03). */
  const qty = (value: number): ReactNode =>
    hideQuantities ? (
      <Chip variant="status" size="sm" status="idle">
        {messages.stocktaking.inStatus.blindBadge}
      </Chip>
    ) : (
      withUom(value, row.uomId)
    );
  /* 그 줄의 LOT 전부 — 쪽을 끝까지 받는다(첫 50건에서 잘리지 않게 · 사용자 지시 omf-all-around#405). */
  const lots = useAllBalances({
    groupBy: 'LOT',
    warehouseId,
    itemId: row.itemId,
    ...(row.locationId === null ? {} : { locationId: row.locationId }),
    itemTypeCode: [...STOCK_SCOPE_ITEM_TYPES[scope]],
  });
  const pending = usePendingDecisions({ warehouseId, itemId: row.itemId }, scope);
  const uom = describeReference(toReference(uomLookup, row.uomId));

  const lotColumns: Column<BalanceView>[] = [
    {
      key: 'lot',
      header: t.rowDetail.lotNo,
      width: '200px',
      /* LOT 번호는 왼쪽, 나머지는 가운데(사용자 지시 · omf-all-around#395). */
      align: 'start',
      render: (lot) =>
        /* 응답의 LOT 번호를 그대로 쓴다(omf-all-around#379). */
        lot.lotId === null ? t.values.noLot : (lot.lotNo ?? t.values.unknown),
    },
    {
      key: 'onHand',
      header: t.table.onHandQty,
      width: '96px',
      align: 'center',
      render: (lot) => withUom(lot.onHandQty, lot.uomId),
    },
    {
      key: 'available',
      header: t.table.availableQty,
      width: '96px',
      align: 'center',
      render: (lot) => withUom(lot.availableQty, lot.uomId),
    },
    {
      key: 'blocked',
      header: t.table.blockedQty,
      width: '96px',
      align: 'center',
      render: (lot) => withUom(lot.blockedQty, lot.uomId),
    },
    {
      key: 'quality',
      header: t.table.qualityStatus,
      width: '120px',
      align: 'center',
      render: (lot) =>
        lot.qualityStatusCode === null ? (
          t.values.empty
        ) : (
          <Chip variant="status" size="sm" status={qualityTone(lot.qualityStatusCode)}>
            {codeNames.quality(lot.qualityStatusCode)}
          </Chip>
        ),
    },
  ];

  const decisionColumns: Column<PendingDecision>[] = [
    {
      key: 'lot',
      header: t.rowDetail.lotNo,
      width: '200px',
      /* LOT 번호는 왼쪽, 나머지는 가운데(사용자 지시 · omf-all-around#395). */
      align: 'start',
      render: (d) => d.lotNo ?? t.values.noLot,
    },
    {
      key: 'type',
      header: t.rowDetail.decisionType,
      width: '120px',
      align: 'center',
      render: (d) =>
        t.pick.types[d.dispositionTypeCode as keyof typeof t.pick.types] ?? d.dispositionTypeCode,
    },
    {
      key: 'qty',
      header: t.rowDetail.decisionQty,
      width: '120px',
      align: 'center',
      /* 판정은 이 줄 품목의 것이라 단위도 이 줄의 단위다. */
      render: (d) => withUom(d.decisionQty, row.uomId),
    },
  ];

  return (
    <>
      <DetailBlock title={t.rowDetail.info} actions={actions}>
        <InfoTable
          label={t.rowDetail.summary}
          /*
           * 품목코드 · 품목명 · 위치는 한 줄씩(긴 품목명이 두 줄로 꺾이지 않게), 수량은 보유 · 단위 / 가용 · 보류로
           * 짝짓는다. 칸 폭과 상관없이 같은 두 짝 칸 — 넓은 칸에서 줄마다 짝 수가 달라 세로선이 어긋나던 것(사용자 지시 2026-12-03).
           */
          items={[
            {
              key: 'itemCode',
              label: t.table.itemCode,
              value: <strong className="stock-status-item-code">{itemCode}</strong>,
              wide: true,
            },
            { key: 'itemName', label: t.table.itemName, value: itemName, wide: true },
            ...(locationName === null
              ? []
              : [{ key: 'location', label: t.table.location, value: locationName, wide: true }]),
            {
              key: 'onHand',
              label: t.detail.onHandQty,
              value: qty(row.onHandQty),
              breakBefore: true,
            },
            { key: 'uom', label: t.detail.uom, value: uom },
            { key: 'available', label: t.detail.availableQty, value: qty(row.availableQty) },
            { key: 'blocked', label: t.detail.blockedQty, value: qty(row.blockedQty) },
          ]}
        />
      </DetailBlock>

      {countInput}

      <DetailBlock title={t.rowDetail.lots} divided>
        {lots.isPending ? (
          <div role="status" aria-label={t.rowDetail.lots}>
            <SkeletonText lines={2} />
          </div>
        ) : (
          <div className="stock-status-row-detail-table">
            <Table
              density="compact"
              aria-label={t.rowDetail.lots}
              columns={
                hideQuantities
                  ? lotColumns.filter(
                      (column) => !['onHand', 'available', 'blocked'].includes(column.key),
                    )
                  : lotColumns
              }
              rows={lots.data ?? []}
              getRowId={(lot) => String(lot.lotId ?? 'none')}
              empty={<EmptyState size="sm" title={t.rowDetail.noLots} />}
            />
          </div>
        )}
      </DetailBlock>

      <DetailBlock title={t.rowDetail.pending} divided>
        <div className="stock-status-row-detail-table">
          <Table
            density="compact"
            aria-label={t.rowDetail.pending}
            /* 블라인드 실사 동안 처리 대기 수량도 내지 않는다(다른 수량 칸과 같은 규칙 · 사용자 지시 2026-12-03). */
            columns={
              hideQuantities
                ? decisionColumns.filter((column) => column.key !== 'qty')
                : decisionColumns
            }
            rows={pending.data ?? []}
            getRowId={(d) => String(d.dispositionDecisionId)}
            empty={<EmptyState size="sm" title={t.rowDetail.noPending} />}
          />
        </div>
      </DetailBlock>
    </>
  );
};
