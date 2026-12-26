import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { locationMarkerLabel } from '../../patterns/location-label';
import { shortLotNoOf } from '../../patterns/lot-short-no';
import { formatQty } from '../../patterns/package-qty';
import {
  PcGrid,
  PcLoadFailed,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import { PuButton, PuDialog, PuEmpty, PuScrollList, puCx } from '../../patterns/pop-uniform';
import { formatTransactionAt } from '../stock-status/as-of';
import { locationPathOf, warehousePathOf } from '../stock-status/place-label';
import { QTY_SIGN, transactionTypeLabel } from '../stock-status/transaction-label';
import { toHistoryLineKey, type HistoryLineView } from '../stock-status/types';
import { useLotHistory, useLotOnHand, useUomCodes, useWarehouses, type Balance } from './queries';
import './lot-history.css';

const t = messages.popStockInquiry;

export type LotBalance = Balance & { lotId: number; lotNo: string };

const hasLot = (row: Balance): row is LotBalance => row.lotId != null && row.lotNo != null;

export const LotHistoryLink = ({
  row,
  onOpen,
  children,
}: {
  row: Balance;
  onOpen: (lot: LotBalance) => void;
  children?: ReactNode;
}) =>
  hasLot(row) ? (
    <button
      type="button"
      className="plh-link"
      aria-haspopup="dialog"
      onClick={(event) => {
        event.stopPropagation();
        onOpen(row);
      }}
    >
      {children ?? row.lotNo}
    </button>
  ) : (
    (row.lotNo ?? t.detail.noLot)
  );

const placeOf = (row: HistoryLineView): string => locationPathOf(row, locationMarkerLabel);

const TypeCell = ({ row }: { row: HistoryLineView }) => (
  <>
    {transactionTypeLabel(row)}
    {row.directionCode === 'MOVE' && row.to?.inventoryStatusCode === 'IN_TRANSIT' ? (
      <span className="plh-note">{t.itemTable.inTransit}</span>
    ) : null}
  </>
);

const QtyCell = ({ row }: { row: HistoryLineView }) => (
  <span className={`plh-qty is-${row.directionCode.toLowerCase()}`}>
    {`${QTY_SIGN[row.directionCode]}${formatQty(row.qty)}`}
  </span>
);

type LotHistory = ReturnType<typeof useLotHistory>;

const loadMore = (list: LotHistory): void => {
  if (list.hasNextPage && !list.isFetching) void list.fetchNextPage();
};

const TouchHistory = ({ list }: { list: LotHistory }) => {
  if (list.isError) {
    return (
      <PuEmpty icon="bad" title={t.lotHistory.loadFailed}>
        <PuButton onClick={() => void list.refetch()}>{t.retry}</PuButton>
      </PuEmpty>
    );
  }
  if (list.isPending) return <div className="pst-loading" aria-busy="true" />;
  if (list.data.items.length === 0) return <PuEmpty title={t.lotHistory.empty} />;

  return (
    <PuScrollList
      className="table"
      label={t.lotHistory.title}
      total={list.data.total}
      onNearEnd={() => {
        loadMore(list);
      }}
    >
      <table className="pu-table lg">
        <colgroup>
          <col className="plh-col-at" />
          <col />
          <col className="plh-col-qty" />
          <col className="plh-col-warehouse" />
          <col className="plh-col-place" />
        </colgroup>
        <thead>
          <tr>
            <th>{t.lotHistory.at}</th>
            <th>{t.lotHistory.type}</th>
            <th>{t.lotHistory.qty}</th>
            <th>{t.warehouse.label}</th>
            <th>{t.detail.location}</th>
          </tr>
        </thead>
        <tbody>
          {list.data.items.map((row) => (
            <tr key={toHistoryLineKey(row)} data-scroll-row={row.inventoryTransactionLineId}>
              <td className="mid">{formatTransactionAt(row.occurredAt)?.slice('YYYY-'.length)}</td>
              <td>
                <TypeCell row={row} />
              </td>
              <td className="num big">
                <QtyCell row={row} />
              </td>
              <td className="mid">{warehousePathOf(row)}</td>
              <td className="mid">{placeOf(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </PuScrollList>
  );
};

const pcColumns = (): PcColumn<HistoryLineView>[] => [
  pcMidColumn('no', t.columns.no, 52, (_row, index) => index + 1),
  pcMidColumn('at', t.lotHistory.at, 150, (row) => formatTransactionAt(row.occurredAt)),
  {
    key: 'type',
    header: t.lotHistory.type,
    width: 200,
    render: (row) => <TypeCell row={row} />,
  },
  pcQtyColumn('qty', t.lotHistory.qty, 110, (row) => <QtyCell row={row} />),
  pcMidColumn('warehouse', t.warehouse.label, 150, warehousePathOf),
  pcTextColumn('place', t.detail.location, undefined, placeOf),
  pcTextColumn('transactionNo', t.lotHistory.transactionNo, 210, (row) => row.transactionNo),
];

const PcHistory = ({ list }: { list: LotHistory }) => (
  <PcGrid
    label={t.lotHistory.title}
    storageKey="omf-mes:pop-pc:columns:stock:lot-history"
    columns={pcColumns()}
    rows={list.data?.items ?? []}
    rowKey={toHistoryLineKey}
    rowClass={() => 'is-fixed'}
    isLoading={list.isPending}
    onNearEnd={() => {
      loadMore(list);
    }}
    empty={
      list.isError ? (
        <PcLoadFailed
          title={t.lotHistory.loadFailed}
          retryLabel={t.retry}
          onRetry={() => void list.refetch()}
        />
      ) : (
        t.lotHistory.empty
      )
    }
  />
);

export const LotHistoryDialog = ({
  lot,
  warehouseId,
  isPc = false,
  onClose,
}: {
  lot: LotBalance;
  warehouseId: number;
  isPc?: boolean;
  onClose: () => void;
}) => {
  const list = useLotHistory(lot.lotId, warehouseId);
  const onHand = useLotOnHand(lot.lotId, warehouseId);
  const uomOf = useUomCodes();
  const shortLotNo = isPc ? null : shortLotNoOf(lot.lotNo);
  const warehouse = useWarehouses().data?.find((each) => each.warehouseId === warehouseId);

  return (
    <PuDialog title={t.lotHistory.title} wide closeInHead onClose={onClose}>
      <div className={puCx('plh-body', isPc && 'is-pc')}>
        <div className="plh-lot">
          <span className="pu-itemname">
            <span className="code">{lot.itemCode}</span>
            <b>{lot.itemName}</b>
          </span>
          <dl>
            <div className="plh-lotno">
              <dt>{t.detail.lotNo}</dt>
              {shortLotNo === null ? null : <dd>{shortLotNo}</dd>}
              <dd className={puCx(shortLotNo !== null && 'pu-lotno')}>{lot.lotNo}</dd>
            </div>
            {warehouse === undefined ? null : (
              <div>
                <dt>{t.warehouse.label}</dt>
                <dd>{`${warehouse.warehouseCode} ${warehouse.warehouseName}`}</dd>
              </div>
            )}
            {onHand.data === undefined ? null : (
              <div>
                <dt>{t.detail.onHand}</dt>
                <dd>
                  <b>{`${formatQty(onHand.data)} ${uomOf(lot.uomId)}`}</b>
                </dd>
              </div>
            )}
          </dl>
        </div>
        <div className="plh-list">
          {isPc ? <PcHistory list={list} /> : <TouchHistory list={list} />}
        </div>
      </div>
    </PuDialog>
  );
};
