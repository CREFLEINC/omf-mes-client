import { messages } from '@omf-mes/i18n';
import { useDeferredValue, useMemo, useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import {
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcSearchField,
  PcSection,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import type { IssueRequestRow } from '../pop-home/issue-requests';
import { useUomCodes } from '../pop-stock-inquiry/queries';
import { RECEIPT_CLASS } from './columns';
import {
  findItems,
  itemReceiptStateOf,
  packTextOf,
  requestItemsOf,
  type RequestDirection,
  type RequestItem,
} from './model';
import type { useRequestDetail } from './queries';

const t = messages.popIssueRequests;
const stock = messages.popStockInquiry;

const itemState = (item: RequestItem, isDone: boolean) => {
  if (isDone || item.remainingQty === 0) return { text: t.items.done, tone: undefined };
  if (item.hasNoStock) return { text: t.items.noStock, tone: 'psi-bad' };

  return item.pickedQty > 0
    ? { text: t.items.picking, tone: 'psi-new' }
    : { text: t.items.waiting, tone: undefined };
};

const receiptItemState = (item: RequestItem, isDone: boolean) => {
  const receipt = itemReceiptStateOf(item, isDone);
  if (receipt !== null) return { text: t.states[receipt], tone: RECEIPT_CLASS[receipt] };

  return isDone ? { text: t.receipt.notIssued, tone: undefined } : itemState(item, isDone);
};

const qtyTextOf = (qty: number | null): string => (qty === null ? stock.none : formatQty(qty));

const SHOWN_LOTS = 4;

const lotsTextOf = ({ inTransitLotNos }: RequestItem): string => {
  if (inTransitLotNos.length === 0) return stock.none;
  const shown = inTransitLotNos.slice(0, SHOWN_LOTS).join(', ');
  const more = inTransitLotNos.length - SHOWN_LOTS;

  return more > 0 ? messages.popChrome.home.issueMore(shown, more) : shown;
};

export const RequestItemsPane = ({
  direction,
  request,
  detail,
  isSettling,
  placeNameOf,
}: {
  direction: RequestDirection;
  request: IssueRequestRow | undefined;
  detail: ReturnType<typeof useRequestDetail>;
  isSettling: boolean;
  placeNameOf: (locationId: number, locationCode: string) => string;
}) => {
  const uomOf = useUomCodes();
  const [query, setQuery] = useState('');
  const appliedQuery = useDeferredValue(query);
  const isDone = request?.isDone === true;
  const hasReceipt = (request?.receiptState ?? null) !== null;
  const isReceiptOnly = direction === 'INCOMING' || (isDone && hasReceipt);
  const items = useMemo(
    () => (detail.data === undefined ? [] : requestItemsOf(detail.data)),
    [detail.data],
  );
  const shown = useMemo(() => findItems(items, appliedQuery), [items, appliedQuery]);

  const placesTextOf = ({ places }: RequestItem): string => {
    if (isDone || places.length === 0) return stock.none;

    return places
      .map((place) => {
        const name = placeNameOf(place.locationId, place.locationCode);
        const qty = formatQty(place.qty);

        return place.isHeld ? t.items.heldPlace(name, qty) : t.items.place(name, qty);
      })
      .join(', ');
  };

  const uomTextOf = ({ uom }: RequestItem): string => (typeof uom === 'number' ? uomOf(uom) : uom);

  const packagesTextOf = (item: RequestItem): string =>
    (isDone ? null : packTextOf(item.remainingQty, { ...item, uomCode: uomTextOf(item) })) ??
    stock.none;

  const receiptColumns: PcColumn<RequestItem>[] = [
    pcQtyColumn('issued', t.receipt.issued, 84, (row) => qtyTextOf(row.issuedQty)),
    pcQtyColumn('received', t.receipt.received, 84, (row) => qtyTextOf(row.receivedQty)),
    pcQtyColumn('inTransit', t.receipt.inTransit, 96, (row) => (
      <span className={(row.inTransitQty ?? 0) > 0 ? 'psi-bad' : undefined}>
        {qtyTextOf(row.inTransitQty)}
      </span>
    )),
    {
      ...pcTextColumn<RequestItem>('inTransitLots', t.receipt.inTransitLots, 240, lotsTextOf),
      title: (row) => row.inTransitLotNos.join(', '),
    },
  ];

  const itemColumns: PcColumn<RequestItem>[] = [
    pcMidColumn('no', stock.columns.no, 44, (_row, index) => index + 1),
    pcMidColumn('state', t.state, 90, (row) => {
      const { text, tone } = isReceiptOnly ? receiptItemState(row, isDone) : itemState(row, isDone);

      return <span className={tone}>{text}</span>;
    }),
    pcTextColumn('itemCode', stock.columns.itemCode, 130, (row) => row.itemCode),
    pcTextColumn('itemName', stock.columns.itemName, undefined, (row) => row.itemName),
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 220,
      render: (row) => <PcItemSpec spec={row.itemSpec} />,
    },
  ];

  const pickingColumns: PcColumn<RequestItem>[] = [
    pcQtyColumn('requested', t.items.requested, 84, (row) => formatQty(row.requestedQty)),
    pcQtyColumn('picked', t.items.picked, 84, (row) => formatQty(row.pickedQty)),
    pcQtyColumn('remaining', t.items.remaining, 84, (row) => <b>{formatQty(row.remainingQty)}</b>),
    pcMidColumn('uom', stock.columns.uom, 54, uomTextOf),
    pcTextColumn('packages', t.items.packages, 170, packagesTextOf),
    pcTextColumn('places', t.items.places, 420, placesTextOf),
    pcQtyColumn('packageQty', t.items.packageQty, 84, (row) => qtyTextOf(row.packageQty)),
    pcQtyColumn('boxQty', t.items.boxQty, 84, (row) => qtyTextOf(row.boxQty)),
    ...(hasReceipt ? receiptColumns : []),
  ];

  const columns = [
    ...itemColumns,
    ...(isReceiptOnly
      ? [
          pcMidColumn<RequestItem>('uom', stock.columns.uom, 54, uomTextOf),
          pcQtyColumn<RequestItem>('requested', t.items.requested, 84, (row) =>
            formatQty(row.requestedQty),
          ),
          pcQtyColumn<RequestItem>('picked', t.items.picked, 84, (row) => formatQty(row.pickedQty)),
          ...receiptColumns,
        ]
      : pickingColumns),
  ];

  const emptyText = (): string => {
    if (request === undefined) return t.awaiting;

    return items.length === 0 ? t.noItems : t.items.noMatch;
  };

  return (
    <PcSection
      title={t.items.title}
      head={
        request === undefined ? null : (
          <>
            <span className="psi-note">{request.requestNo}</span>
            {detail.data === undefined ? null : (
              <span className="psi-note">
                {shown.length === items.length
                  ? stock.counts.items(items.length)
                  : t.items.found(shown.length, items.length)}
              </span>
            )}
          </>
        )
      }
      tools={
        <PcSearchField
          label={t.items.search}
          placeholder={t.items.searchHint}
          value={query}
          isSide
          isLocked={request === undefined}
          onChange={setQuery}
          onSubmit={() => undefined}
        />
      }
    >
      <PcGrid
        key={`${appliedQuery}|${String(isReceiptOnly)}`}
        label={t.items.title}
        storageKey={`omf-mes:pop-pc:columns:issue-request-item-${isReceiptOnly ? 'receipts' : 'places'}`}
        columns={columns}
        rows={shown}
        rowKey={(row) => String(row.itemId)}
        rowClass={() => 'is-fixed'}
        isLoading={request !== undefined && (isSettling || detail.isPending)}
        empty={
          detail.isError ? (
            <PcLoadFailed
              title={t.detailFailed}
              retryLabel={stock.retry}
              onRetry={() => void detail.refetch()}
            />
          ) : (
            emptyText()
          )
        }
      />
    </PcSection>
  );
};
