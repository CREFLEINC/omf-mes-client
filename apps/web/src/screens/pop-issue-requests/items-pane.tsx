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
import { findItems, packTextOf, requestItemsOf, type RequestItem } from './model';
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

export const RequestItemsPane = ({
  request,
  detail,
  isSettling,
  placeNameOf,
}: {
  request: IssueRequestRow | undefined;
  detail: ReturnType<typeof useRequestDetail>;
  isSettling: boolean;
  placeNameOf: (locationId: number, locationCode: string) => string;
}) => {
  const uomOf = useUomCodes();
  const [query, setQuery] = useState('');
  const appliedQuery = useDeferredValue(query);
  const isDone = request?.isDone === true;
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

  const sizeTextOf = (size: number | null): string =>
    size === null ? stock.none : formatQty(size);

  const columns: PcColumn<RequestItem>[] = [
    pcMidColumn('no', stock.columns.no, 44, (_row, index) => index + 1),
    pcMidColumn('state', t.state, 90, (row) => {
      const { text, tone } = itemState(row, isDone);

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
    pcQtyColumn('requested', t.items.requested, 84, (row) => formatQty(row.requestedQty)),
    pcQtyColumn('picked', t.items.picked, 84, (row) => formatQty(row.pickedQty)),
    pcQtyColumn('remaining', t.items.remaining, 84, (row) => <b>{formatQty(row.remainingQty)}</b>),
    pcMidColumn('uom', stock.columns.uom, 54, uomTextOf),
    pcTextColumn('packages', t.items.packages, 170, packagesTextOf),
    pcTextColumn('places', t.items.places, 420, placesTextOf),
    pcQtyColumn('packageQty', t.items.packageQty, 84, (row) => sizeTextOf(row.packageQty)),
    pcQtyColumn('boxQty', t.items.boxQty, 84, (row) => sizeTextOf(row.boxQty)),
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
        key={appliedQuery}
        label={t.items.title}
        storageKey="omf-mes:pop-pc:columns:issue-request-item-places"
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
