import { Button, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { formatQty } from '../../patterns/package-qty';
import { locationLabelOf, warehouseLabelOf } from './balance-table';
import { CutCell } from './cut-cells';
import { DetailBlock } from './detail-block';
import type { ReferenceSource } from './lookups';
import { useAllBalances } from './queries';
import { toRowKey, type BalanceView } from './types';

const t = messages.stockStatus;

export interface LotPlacesProps {
  plantId: number;
  lotId: number;
  warehouses: ReferenceSource;
}

export const LotPlaces = ({ plantId, lotId, warehouses }: LotPlacesProps) => {
  const places = useAllBalances({ groupBy: 'LOCATION', plantId, lotId });

  const columns: Column<BalanceView>[] = [
    {
      key: 'warehouse',
      header: t.table.warehouse,
      width: '200px',
      render: (row) => <CutCell text={warehouseLabelOf(row, warehouses)} maxWidth={320} />,
    },
    {
      key: 'location',
      header: t.table.location,
      width: '160px',
      align: 'center',
      render: (row) => <CutCell text={locationLabelOf(row)} maxWidth={320} />,
    },
    {
      key: 'onHand',
      header: t.table.onHandQty,
      width: '88px',
      align: 'center',
      render: (row) => formatQty(row.onHandQty),
    },
    {
      key: 'available',
      header: t.table.availableQty,
      width: '88px',
      align: 'center',
      render: (row) => formatQty(row.availableQty),
    },
    {
      key: 'inTransit',
      header: t.table.inTransitQty,
      width: '88px',
      align: 'center',
      render: (row) => formatQty(row.inTransitQty),
    },
  ];

  return (
    <DetailBlock title={t.rowDetail.lotPlaces} divided>
      {places.isError ? (
        <EmptyState
          size="sm"
          title={t.material.failed}
          action={
            <Button
              size="sm"
              variant="outlined"
              onClick={() => {
                void places.refetch();
              }}
            >
              {messages.common.retry}
            </Button>
          }
        />
      ) : places.isPending ? (
        <div role="status" aria-label={t.rowDetail.lotPlaces}>
          <SkeletonText lines={2} />
        </div>
      ) : (
        <div className="stock-status-row-detail-table">
          <Table
            density="compact"
            aria-label={t.rowDetail.lotPlaces}
            columns={columns}
            rows={places.data}
            getRowId={toRowKey}
            empty={<EmptyState size="sm" title={t.rowDetail.noLotPlaces} />}
          />
        </div>
      )}
    </DetailBlock>
  );
};
