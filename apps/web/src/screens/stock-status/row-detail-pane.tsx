import { Chip, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import type { StockCodeNames } from './code-names';
import { qualityTone } from './code-tone';
import { DetailBlock, InfoTable } from './detail-block';
import {
  LotDispositionActions,
  usePendingDecisions,
  type PendingDecision,
} from './lot-disposition-actions';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { useBalanceList } from './queries';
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
}

/**
 * 품목별 · 위치별에서 고른 줄의 상세(omf-all-around#375 · 사용자 지시 2026-12-02 「LOT별처럼 동작」).
 * 한 줄이 여러 LOT 의 합이라 LOT 상세 대신 **그 줄에 든 LOT** 과 **처리 대기 판정**을 보인다. 맨 위 [재등록] · [폐기 요청]은
 * 이 줄의 창고 · 품목으로 처리 대기 판정을 찾는다(여럿이면 고르는 창이 먼저 선다).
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
}: RowDetailPaneProps) => {
  /* 블라인드 실사 중에는 수량 대신 「블라인드」 표식(LOT 정보 초기 수량과 같다 · 사용자 지시 2026-12-03). */
  const qty = (value: number): ReactNode =>
    hideQuantities ? (
      <Chip variant="status" size="sm" status="idle">
        {messages.stocktaking.inStatus.blindBadge}
      </Chip>
    ) : (
      value
    );
  const lots = useBalanceList({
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
      render: (lot) => lot.onHandQty,
    },
    {
      key: 'available',
      header: t.table.availableQty,
      width: '96px',
      align: 'center',
      render: (lot) => lot.availableQty,
    },
    {
      key: 'blocked',
      header: t.table.blockedQty,
      width: '96px',
      align: 'center',
      render: (lot) => lot.blockedQty,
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
      render: (d) => d.decisionQty,
    },
  ];

  return (
    <>
      <DetailBlock
        title={t.rowDetail.info}
        actions={
          <div className="stock-status-detail-actions">
            {/* [폐기 요청]은 「폐기 전표 관리」 탭에 둔다 — 여기는 [재등록]만(사용자 지시 · omf-all-around#395). */}
            <LotDispositionActions
              target={{ warehouseId, itemId: row.itemId }}
              scope={scope}
              only="reinstate"
            />
          </div>
        }
      >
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
            { key: 'onHand', label: t.detail.onHandQty, value: qty(row.onHandQty), breakBefore: true },
            { key: 'uom', label: t.detail.uom, value: uom },
            { key: 'available', label: t.detail.availableQty, value: qty(row.availableQty) },
            { key: 'blocked', label: t.detail.blockedQty, value: qty(row.blockedQty) },
          ]}
        />
      </DetailBlock>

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
              rows={lots.data?.items ?? []}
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
