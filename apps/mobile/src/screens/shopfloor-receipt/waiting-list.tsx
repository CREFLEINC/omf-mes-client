import { requestNoOf } from '@omf-mes/api-client';
import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { EmptyList, RefreshBar } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { useListRefresh } from '../../patterns/list-refresh';
import { useLoadFailure } from '../../patterns/load-failure';
import { useOnlineStatus } from '../../patterns/online-status';
import { useItemLabels } from '../../patterns/masters';
import { plantMonthDay } from '../../patterns/plant-time';
import {
  dueDayTextOf,
  leadNameOf,
  matchesOrder,
  OrderTable,
  ProgressBar,
  type OrderTableGroup,
} from '../material-picking/order-list';
import type { PickingOrder } from '../material-picking/picking';
import { EntryTable, ReceiptFailureText, type EntryFacts } from './entry-table';
import { useIssueLines, useWaitingIssues, useWaitingItemIds, useWaitingOrders } from './queries';
import type { ReceiptFailure } from './batch';
import { groupOrdersByPlace, placeOfOrder, receivedKindsOf, withWarehouse } from './request-lines';
import {
  demandLineOf,
  lineNamesOf,
  lineTextOf,
  lotTallyOf,
  type DemandLine,
  type GoodsIssueLine,
} from './receipt';
import {
  groupWaitingBySource,
  splitByOrder,
  waitingEntriesOf,
  type WaitingEntry,
  type WaitingSource,
} from './waiting';
import '../material-picking/screen.css';

const t = messages.shopfloorReceipt.waiting;

const groupsByPlace =
  (warehouseCode: string | null) =>
  (orders: readonly PickingOrder[]): OrderTableGroup[] =>
    groupOrdersByPlace(orders, warehouseCode).map(({ place, orders: own }) => ({
      key: place,
      title: place,
      span: null,
      orders: own,
    }));

const openLabelOf = (order: PickingOrder): string => t.open(requestNoOf(order));

const RequestHead = ({ order, place }: { order: PickingOrder; place: string }) => {
  const kinds = receivedKindsOf(order);

  return (
    <div className="shopfloor-receipt__request">
      <div className="shopfloor-receipt__request-head">
        <h2 className="shopfloor-receipt__waiting-title">{leadNameOf(order)}</h2>
        <span>{place}</span>
      </div>
      {kinds === null || kinds.total === 0 ? null : (
        <div className="shopfloor-receipt__request-progress">
          <span>{t.received}</span>
          <ProgressBar {...kinds} label={t.receivedOf(kinds.done, kinds.total)} />
        </div>
      )}
    </div>
  );
};

const ResumeCard = ({
  name,
  place,
  day,
  checked,
  onResume,
}: {
  name: string;
  place: string;
  day: string;
  checked: string;
  onResume: () => void;
}) => (
  <section className="shopfloor-receipt__resume" aria-label={t.resume.title}>
    <div>
      <h2 className="shopfloor-receipt__resume-title">{t.resume.title}</h2>
      <p className="shopfloor-receipt__resume-work">
        <strong>{name}</strong>
        <FitName text={place} min={10} lines={1} plain />
      </p>
      <p>
        <span>{day}</span>
        <strong>{checked}</strong>
      </p>
    </div>
    <Button variant="filled" size="2xl" onClick={onResume}>
      {t.resume.open}
    </Button>
  </section>
);

export const WaitingIssueList = ({
  warehouseId,
  warehouseCode,
  resumeIssueId,
  isQueued,
  confirmedOf,
  failures,
  openedOrderId,
  onOpenOrder,
  onOpen,
  onCancelReceipt,
  onScan,
}: {
  warehouseId: number | 'plant';
  warehouseCode: string | null;
  resumeIssueId: number | null;
  isQueued: (goodsIssueId: number) => boolean;
  confirmedOf: (goodsIssueId: number, lines: readonly GoodsIssueLine[] | undefined) => number;
  failures: readonly ReceiptFailure[];
  openedOrderId: number | null;
  onOpenOrder: (pickingOrderId: number | null) => void;
  onOpen: (entry: WaitingEntry) => void;
  onCancelReceipt: () => void;
  onScan: (code: string) => void;
}) => {
  const [term, setTerm] = useState<string | null>(null);
  const needle = term?.trim().toLowerCase() ?? '';
  const failureText = useLoadFailure();
  const waiting = useWaitingIssues(warehouseId);
  const orders = useWaitingOrders(warehouseId);
  const quiet = useListRefresh({
    isPending: waiting.isPending,
    refetch: (options) => Promise.all([waiting.refetch(options), orders.refetch(options)]),
  });
  const all = waitingEntriesOf(
    (waiting.data?.issues ?? []).filter((issue) => !isQueued(issue.goodsIssueId)),
    waiting.data?.partialIds ?? new Set(),
  );
  const partialLines = useIssueLines([...(waiting.data?.partialIds ?? [])]);
  const itemIds = useWaitingItemIds(
    warehouseId,
    all.flatMap((entry) =>
      !entry.partial && (entry.issue.itemCount ?? 0) > 1 ? [entry.issue.goodsIssueId] : [],
    ),
    needle !== '',
  );
  const itemIdsOf = (entry: WaitingEntry): number[] =>
    partialLines.get(entry.issue.goodsIssueId)?.map((line) => line.itemId) ??
    itemIds.data?.get(entry.issue.goodsIssueId) ??
    [];
  const items = useItemLabels(needle === '' ? [] : all.flatMap(itemIdsOf));
  const matches = (entry: WaitingEntry): boolean =>
    [
      ...itemIdsOf(entry).flatMap((itemId) => {
        const item = items.get(itemId);
        return [item?.itemCode, item?.itemName];
      }),
      entry.issue.leadItem?.itemCode,
      entry.issue.leadItem?.itemName,
      ...lineNamesOf(entry.issue),
    ].some((text) => (text ?? '').toLowerCase().includes(needle));
  const split = splitByOrder(all, orders.data ?? []);
  const requests =
    needle === ''
      ? split.requests
      : split.requests.filter(
          ({ order, entries }) => matchesOrder(order, needle) || entries.some(matches),
        );
  const others = needle === '' ? split.others : split.others.filter(matches);
  const rowCount = requests.length + others.length;
  const searching = needle !== '' && itemIds.isLoading;
  const loading = waiting.isPending || (orders.isPending && orders.failureCount === 0);
  const refreshing = !quiet && waiting.isFetching;
  const online = useOnlineStatus();
  const error = waiting.error;
  const shownError = !online && waiting.data !== undefined ? null : error;
  const opened = split.requests.find(({ order }) => order.pickingOrderId === openedOrderId);
  const openedGone = openedOrderId !== null && opened === undefined && !loading;
  useEffect(() => {
    if (openedGone) onOpenOrder(null);
  }, [openedGone, onOpenOrder]);
  useBackStep(opened !== undefined, () => {
    onOpenOrder(null);
  });

  const factsOf = (entry: WaitingEntry): EntryFacts => {
    const { goodsIssueId, goodsIssueNo, leadItem, itemCount, lotCount } = entry.issue;
    const lines = partialLines.get(goodsIssueId);
    const tally = lines === undefined ? null : lotTallyOf(lines);

    return {
      no: goodsIssueNo,
      code: leadItem?.itemCode ?? goodsIssueNo,
      more: leadItem ? Math.max(0, (itemCount ?? 0) - 1) : 0,
      received: tally?.done ?? 0,
      scanned: confirmedOf(goodsIssueId, lines),
      lots: tally?.total ?? lotCount,
    };
  };
  const placeOf = (order: PickingOrder): string => placeOfOrder(order, warehouseCode);
  const lineOf = ({ line }: WaitingSource): DemandLine => ({
    name: withWarehouse(warehouseCode, line?.name ?? t.noLine),
    more: line?.more ?? '',
  });
  const resumed =
    term === null ? all.find((entry) => entry.issue.goodsIssueId === resumeIssueId) : undefined;
  const resumedOrder = split.requests.find(({ entries }) =>
    entries.some((entry) => entry === resumed),
  )?.order;
  const resumeCardOf = (entry: WaitingEntry) => {
    const { code, scanned, lots } = factsOf(entry);
    const line = demandLineOf(entry.issue);

    return {
      name: resumedOrder === undefined ? code : leadNameOf(resumedOrder),
      place:
        resumedOrder === undefined
          ? withWarehouse(warehouseCode, line === null ? t.noLine : lineTextOf(line))
          : placeOf(resumedOrder),
      day: resumedOrder === undefined ? plantMonthDay(entry.at) : dueDayTextOf(resumedOrder),
      checked: t.resume.checked(scanned, lots),
    };
  };
  const entryTable = {
    factsOf,
    lineOf,
    failureOf: (entry: WaitingEntry) =>
      failures.find((each) => each.goodsIssueId === entry.issue.goodsIssueId),
    onOpen,
  };
  const openOrder = (pickingOrderId: number) => {
    const entries = requests.find(({ order }) => order.pickingOrderId === pickingOrderId)?.entries;
    const [only, ...rest] = entries ?? [];
    if (only !== undefined && rest.length === 0) onOpen(only);
    else onOpenOrder(pickingOrderId);
  };

  if (opened !== undefined) {
    return (
      <section className="shopfloor-receipt__waiting" aria-label={leadNameOf(opened.order)}>
        <RequestHead order={opened.order} place={placeOf(opened.order)} />
        {shownError === null ? null : (
          <FailureBanner variant="error" title={failureText(shownError, t.loadFailed)} />
        )}
        <EntryTable {...entryTable} groups={groupWaitingBySource(opened.entries)} grouped={false} />
      </section>
    );
  }

  return (
    <>
      {resumed === undefined ? null : (
        <ResumeCard
          {...resumeCardOf(resumed)}
          onResume={() => {
            onOpen(resumed);
          }}
        />
      )}
      <section className="shopfloor-receipt__waiting" aria-label={t.title}>
        <div className="shopfloor-receipt__waiting-head filter-box">
          <h2 className="shopfloor-receipt__waiting-title">
            {t.title}
            {all.length === 0 || waiting.data === undefined ? null : <span>{rowCount}</span>}
          </h2>
          <span className="shopfloor-receipt__waiting-actions">
            <Button
              variant="outlined"
              size="sm"
              trailingIcon={<Icon name="chevron_right" size={18} />}
              onClick={onCancelReceipt}
            >
              {messages.shopfloorReceipt.receiptCancel.open}
            </Button>
            {all.length === 0 && term === null ? null : (
              <ItemFilterButton iconOnly term={term} onTerm={setTerm} />
            )}
          </span>
        </div>
        {term === null ? null : (
          <ItemSearch
            term={term}
            onTerm={setTerm}
            onScan={onScan}
            autoFocus={false}
            placeholder={t.search}
            label={t.search}
          />
        )}
        {shownError === null ? null : (
          <FailureBanner variant="error" title={failureText(shownError, t.loadFailed)} />
        )}
        {!loading && error === null && all.length === 0 ? (
          <EmptyList text={refreshing ? t.loading : t.none} />
        ) : null}
        {all.length > 0 && rowCount === 0 ? (
          <EmptyList compact text={searching ? t.loading : messages.common.itemFilter.noMatch} />
        ) : null}
        {requests.length === 0 && !(loading && rowCount === 0) ? null : (
          <OrderTable
            orders={requests.map(({ order }) => order)}
            loading={loading && rowCount === 0}
            doneCountOf={(order) => receivedKindsOf(order)?.done}
            totalCountOf={(order) => receivedKindsOf(order)?.total ?? 0}
            nameOf={openLabelOf}
            toLabel={t.orderTo}
            toOf={dueDayTextOf}
            groupsOf={groupsByPlace(warehouseCode)}
            groupCountOf={t.waitingCount}
            isActive={(order) => order === resumedOrder}
            progressLabelOf={t.receivedOf}
            noteOf={(order) =>
              failures
                .filter(({ goodsIssueId }) =>
                  requests.some(
                    (each) =>
                      each.order === order &&
                      each.entries.some((entry) => entry.issue.goodsIssueId === goodsIssueId),
                  ),
                )
                .map((failure) => (
                  <ReceiptFailureText key={failure.goodsIssueId} failure={failure} />
                ))
            }
            onChoose={openOrder}
          />
        )}
        {others.length === 0 ? null : (
          <EntryTable
            {...entryTable}
            groups={groupWaitingBySource(others)}
            grouped
            firstNo={requests.length + 1}
          />
        )}
      </section>
      {!loading && error === null && all.length === 0 ? (
        <RefreshBar
          refreshing={refreshing}
          onRefresh={() => {
            void waiting.refetch();
            void orders.refetch();
          }}
        />
      ) : null}
    </>
  );
};
