import { requestNoOf } from '@omf-mes/api-client';
import { Icon } from '@crefle/web-ui';
import { masterName, messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { EmptyList, RefreshBar } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { useListRefresh } from '../../patterns/list-refresh';
import { useLoadFailure } from '../../patterns/load-failure';
import { useItemLabels } from '../../patterns/masters';
import { leadNameOf, matchesOrder, OrderTable, ProgressBar } from '../material-picking/order-list';
import type { PickingOrder } from '../material-picking/picking';
import type { UnfinishedTransfer, useUnfinishedTransfers } from '../stock-transfer/queries';
import { EntryTable, ReceiptFailureText, type EntryFacts } from './entry-table';
import { useIssueLines, useWaitingIssues, useWaitingItemIds, useWaitingOrders } from './queries';
import type { ReceiptFailure } from './batch';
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

const lineTextOfOrder = (order: PickingOrder): string => {
  if (order.productionLine) return masterName(order.productionLine, order.productionLine.lineName);

  const line = demandLineOf(order);

  return line === null ? t.noLine : lineTextOf(line);
};

const openLabelOf = (order: PickingOrder): string => t.open(requestNoOf(order));

const RequestHead = ({ order }: { order: PickingOrder }) => (
  <div className="shopfloor-receipt__request">
    <div className="shopfloor-receipt__request-head">
      <h2 className="shopfloor-receipt__waiting-title">{leadNameOf(order)}</h2>
      <span>{lineTextOfOrder(order)}</span>
    </div>
    {order.receivedItemCount === undefined || order.itemCount === 0 ? null : (
      <div className="shopfloor-receipt__request-progress">
        <span>{t.received}</span>
        <ProgressBar
          done={order.receivedItemCount}
          total={order.itemCount}
          label={t.receivedOf(order.receivedItemCount, order.itemCount)}
        />
      </div>
    )}
  </div>
);

export const WaitingIssueList = ({
  warehouseId,
  isQueued,
  confirmedOf,
  failures,
  arrivals,
  transfers,
  warehouseCodeOf,
  openedOrderId,
  onOpenOrder,
  onOpen,
  onCancelReceipt,
  onScan,
}: {
  warehouseId: number | 'plant';
  isQueued: (goodsIssueId: number) => boolean;
  confirmedOf: (goodsIssueId: number, lines: readonly GoodsIssueLine[] | undefined) => number;
  failures: readonly ReceiptFailure[];
  arrivals: Pick<
    ReturnType<typeof useUnfinishedTransfers>,
    'isPending' | 'error' | 'isFetching' | 'refetch'
  > | null;
  transfers: readonly UnfinishedTransfer[];
  warehouseCodeOf: (warehouseId: number) => string | undefined;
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
    refetch: (options) =>
      Promise.all([waiting.refetch(options), orders.refetch(options), arrivals?.refetch(options)]),
  });
  const all = waitingEntriesOf(
    (waiting.data?.issues ?? []).filter((issue) => !isQueued(issue.goodsIssueId)),
    waiting.data?.partialIds ?? new Set(),
    waiting.isPending ? [] : transfers,
  );
  const partialLines = useIssueLines([...(waiting.data?.partialIds ?? [])]);
  const itemIds = useWaitingItemIds(
    warehouseId,
    all.flatMap((entry) =>
      entry.kind === 'issue' && !entry.partial && (entry.issue.itemCount ?? 0) > 1
        ? [entry.issue.goodsIssueId]
        : [],
    ),
    needle !== '',
  );
  const itemIdsOf = (entry: WaitingEntry): number[] =>
    entry.kind === 'transfer'
      ? entry.found.lines.map((line) => line.itemId)
      : (partialLines.get(entry.issue.goodsIssueId)?.map((line) => line.itemId) ??
        itemIds.data?.get(entry.issue.goodsIssueId) ??
        []);
  const items = useItemLabels(
    needle === ''
      ? transfers.flatMap((each) => each.lines.slice(0, 1).map((line) => line.itemId))
      : all.flatMap(itemIdsOf),
  );
  const matches = (entry: WaitingEntry): boolean =>
    [
      ...itemIdsOf(entry).flatMap((itemId) => {
        const item = items.get(itemId);
        return [item?.itemCode, item?.itemName];
      }),
      ...(entry.kind === 'transfer'
        ? [t.transferFrom(warehouseCodeOf(entry.found.transfer.fromWarehouseId) ?? '')]
        : [
            entry.issue.leadItem?.itemCode,
            entry.issue.leadItem?.itemName,
            ...lineNamesOf(entry.issue),
          ]),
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
  const leadOf = (lines: readonly { itemId: number }[]) => ({
    code: lines[0] === undefined ? undefined : items.get(lines[0].itemId)?.itemCode,
    more: Math.max(0, new Set(lines.map((line) => line.itemId)).size - 1),
    lots: lines.length,
  });
  const loading =
    waiting.isPending ||
    arrivals?.isPending === true ||
    (orders.isPending && orders.failureCount === 0);
  const refreshing = !quiet && (waiting.isFetching || arrivals?.isFetching === true);
  const error = waiting.error ?? arrivals?.error ?? null;
  const opened = split.requests.find(({ order }) => order.pickingOrderId === openedOrderId);
  const openedGone = openedOrderId !== null && opened === undefined && !loading;
  useEffect(() => {
    if (openedGone) onOpenOrder(null);
  }, [openedGone, onOpenOrder]);
  useBackStep(opened !== undefined, () => {
    onOpenOrder(null);
  });

  const factsOf = (entry: WaitingEntry): EntryFacts => {
    if (entry.kind === 'issue') {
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
    }

    const { transfer, lines } = entry.found;
    const lead = leadOf(lines);

    return {
      ...lead,
      no: transfer.stockTransferNo,
      code: lead.code ?? transfer.stockTransferNo,
      received: 0,
      scanned: 0,
    };
  };
  const lineOf = (source: WaitingSource): DemandLine =>
    source.kind === 'request'
      ? (source.line ?? { name: t.noLine, more: '' })
      : { name: t.transferFrom(warehouseCodeOf(source.fromWarehouseId) ?? ''), more: '' };
  const entryTable = {
    factsOf,
    lineOf,
    failureOf: (entry: WaitingEntry) =>
      entry.kind === 'issue'
        ? failures.find((each) => each.goodsIssueId === entry.issue.goodsIssueId)
        : undefined,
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
        <RequestHead order={opened.order} />
        {error === null ? null : (
          <FailureBanner variant="error" title={failureText(error, t.loadFailed)} />
        )}
        <EntryTable {...entryTable} groups={groupWaitingBySource(opened.entries)} grouped={false} />
      </section>
    );
  }

  return (
    <>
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
        {error === null ? null : (
          <FailureBanner variant="error" title={failureText(error, t.loadFailed)} />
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
            doneCountOf={(order) => order.receivedItemCount}
            nameOf={openLabelOf}
            toLabel={t.orderTo}
            toOf={lineTextOfOrder}
            progressLabelOf={t.receivedOf}
            noteOf={(order) =>
              failures
                .filter(({ goodsIssueId }) =>
                  requests.some(
                    (each) =>
                      each.order === order &&
                      each.entries.some(
                        (entry) =>
                          entry.kind === 'issue' && entry.issue.goodsIssueId === goodsIssueId,
                      ),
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
            void arrivals?.refetch();
          }}
        />
      ) : null}
    </>
  );
};
