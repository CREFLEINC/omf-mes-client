import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { locationMarkerLabel } from '../../patterns/location-label';
import { shortLotNoOf } from '../../patterns/lot-short-no';
import { formatQty } from '../../patterns/package-qty';
import {
  PC_PAGE_SIZES,
  PcGrid,
  PcLoadFailed,
  PcPageNav,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  rowsBefore,
  usePcPage,
  type PcColumn,
} from '../../patterns/pop-pc';
import { PuButton, PuDialog, PuEmpty, PuScrollList, puCx } from '../../patterns/pop-uniform';
import { formatTransactionAt } from '../stock-status/as-of';
import { locationPathOf, warehousePathOf } from '../stock-status/place-label';
import { QTY_SIGN, transactionTypeLabel } from '../stock-status/transaction-label';
import { toHistoryLineKey, type HistoryLineView } from '../stock-status/types';
import {
  useLotHistory,
  useLotHistoryPage,
  useLotOnHand,
  useUomCodes,
  useWarehouses,
  type Balance,
} from './queries';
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

interface LotHistoryProps {
  lotId: number;
  warehouseId: number;
}

const TouchHistory = ({ lotId, warehouseId }: LotHistoryProps) => {
  const list = useLotHistory(lotId, warehouseId);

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
        if (list.hasNextPage && !list.isFetching) void list.fetchNextPage();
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

const pcColumns = (before: number): PcColumn<HistoryLineView>[] => [
  pcMidColumn('no', t.columns.no, 52, (_row, index) => before + index + 1),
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

const PcHistory = ({ lotId, warehouseId }: LotHistoryProps) => {
  const page = usePcPage([lotId, warehouseId]);
  const list = useLotHistoryPage(lotId, warehouseId, page);
  const total = list.data?.total ?? 0;

  const grid = (
    <PcGrid
      key={page.page}
      label={t.lotHistory.title}
      storageKey="omf-mes:pop-pc:columns:stock:lot-history"
      columns={pcColumns(rowsBefore(page))}
      rows={list.data?.items ?? []}
      rowKey={toHistoryLineKey}
      rowClass={() => 'is-fixed'}
      isLoading={list.isPending}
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

  if (total <= PC_PAGE_SIZES[0]) return grid;

  return (
    <section className="psi-section">
      <div className="psi-head">
        <span className="psi-note">{messages.screenPatterns.pageNav.total(total)}</span>
        <PcPageNav of={page} total={total} />
      </div>
      {grid}
    </section>
  );
};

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
  const History = isPc ? PcHistory : TouchHistory;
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
          <History lotId={lot.lotId} warehouseId={warehouseId} />
        </div>
      </div>
    </PuDialog>
  );
};
