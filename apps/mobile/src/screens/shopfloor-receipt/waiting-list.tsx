import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { EmptyList, RefreshBar } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { useListRefresh } from '../../patterns/list-refresh';
import { LoadingRows } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { useItemLabels } from '../../patterns/masters';
import { plantClock, plantMonthDay } from '../../patterns/plant-time';
import { rowNumberStyle } from '../../patterns/row-number';
import type { UnfinishedTransfer, useUnfinishedTransfers } from '../stock-transfer/queries';
import { useRemainingLines, useWaitingIssues, useWaitingItemIds } from './queries';
import type { ReceiptFailure } from './batch';
import { LineName } from './line-name';
import { lineNamesOf, type DemandLine } from './receipt';
import {
  groupWaitingBySource,
  waitingEntriesOf,
  type WaitingEntry,
  type WaitingSource,
} from './waiting';
import '../../patterns/list-box.css';

const t = messages.shopfloorReceipt.waiting;

const LotProgress = ({ done, total }: { done: number; total: number }) => (
  <span
    className="shopfloor-receipt__lot-progress"
    role="img"
    aria-label={t.confirmedOf(done, total)}
  >
    {`${String(done)}/${String(total)}`}
    <span>
      <span style={{ width: `${String((done / total) * 100)}%` }} />
    </span>
  </span>
);

export const WaitingIssueList = ({
  warehouseId,
  isQueued,
  confirmedOf,
  failures,
  arrivals,
  transfers,
  warehouseCodeOf,
  onOpen,
  onCancelReceipt,
  onScan,
}: {
  warehouseId: number | 'plant';
  isQueued: (goodsIssueId: number) => boolean;
  confirmedOf: (goodsIssueId: number) => number;
  failures: readonly ReceiptFailure[];
  arrivals: Pick<
    ReturnType<typeof useUnfinishedTransfers>,
    'isPending' | 'error' | 'isFetching' | 'refetch'
  > | null;
  transfers: readonly UnfinishedTransfer[];
  warehouseCodeOf: (warehouseId: number) => string | undefined;
  onOpen: (entry: WaitingEntry) => void;
  onCancelReceipt: () => void;
  onScan: (code: string) => void;
}) => {
  const [term, setTerm] = useState<string | null>(null);
  const needle = term?.trim().toLowerCase() ?? '';
  const failureText = useLoadFailure();
  const waiting = useWaitingIssues(warehouseId);
  const quiet = useListRefresh({
    isPending: waiting.isPending,
    refetch: (options) => Promise.all([waiting.refetch(options), arrivals?.refetch(options)]),
  });
  const all = waitingEntriesOf(
    (waiting.data?.issues ?? []).filter((issue) => !isQueued(issue.goodsIssueId)),
    waiting.data?.partialIds ?? new Set(),
    waiting.isPending ? [] : transfers,
  );
  const remaining = useRemainingLines([...(waiting.data?.partialIds ?? [])]);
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
      : (remaining.get(entry.issue.goodsIssueId)?.map((line) => line.itemId) ??
        itemIds.data?.get(entry.issue.goodsIssueId) ??
        []);
  const items = useItemLabels(
    needle === ''
      ? [...transfers.map((each) => each.lines), ...remaining.values()].flatMap((lines) =>
          lines.slice(0, 1).map((line) => line.itemId),
        )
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
            ...(entry.partial
              ? []
              : [entry.issue.leadItem?.itemCode, entry.issue.leadItem?.itemName]),
            ...lineNamesOf(entry.issue),
          ]),
    ].some((text) => (text ?? '').toLowerCase().includes(needle));
  const list = needle === '' ? all : all.filter(matches);
  const searching = needle !== '' && itemIds.isLoading;
  const leadOf = (lines: readonly { itemId: number }[]) => ({
    code: lines[0] === undefined ? undefined : items.get(lines[0].itemId)?.itemCode,
    more: Math.max(0, new Set(lines.map((line) => line.itemId)).size - 1),
    lots: lines.length,
  });
  const loading = waiting.isPending || arrivals?.isPending === true;
  const refreshing = !quiet && (waiting.isFetching || arrivals?.isFetching === true);
  const error = waiting.error ?? arrivals?.error ?? null;
  const groups = groupWaitingBySource(list);
  const firstNoOf = new Map<string, number>();
  groups.reduce((before, group) => {
    firstNoOf.set(group.key, before);
    return before + group.entries.length;
  }, 1);

  const factsOf = (
    entry: WaitingEntry,
  ): { no: string; code: string; more: number; lots: number | undefined } => {
    if (entry.kind === 'issue') {
      const { goodsIssueId, goodsIssueNo, leadItem, itemCount, lotCount } = entry.issue;
      const left = remaining.get(goodsIssueId);

      if (left !== undefined && left.length > 0) {
        const lead = leadOf(left);

        return { ...lead, no: goodsIssueNo, code: lead.code ?? goodsIssueNo };
      }

      return {
        no: goodsIssueNo,
        code: leadItem?.itemCode ?? goodsIssueNo,
        more: leadItem ? Math.max(0, (itemCount ?? 0) - 1) : 0,
        lots: lotCount,
      };
    }

    const { transfer, lines } = entry.found;
    const lead = leadOf(lines);

    return {
      ...lead,
      no: transfer.stockTransferNo,
      code: lead.code ?? transfer.stockTransferNo,
    };
  };
  const lineOf = (source: WaitingSource): DemandLine =>
    source.kind === 'request'
      ? (source.line ?? { name: t.noLine, more: '' })
      : { name: t.transferFrom(warehouseCodeOf(source.fromWarehouseId) ?? ''), more: '' };

  return (
    <>
      <section className="shopfloor-receipt__waiting" aria-label={t.title}>
        <div className="shopfloor-receipt__waiting-head filter-box">
          <h2 className="shopfloor-receipt__waiting-title">
            {t.title}
            {all.length === 0 || waiting.data === undefined ? null : <span>{list.length}</span>}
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
        {all.length > 0 && list.length === 0 ? (
          <EmptyList compact text={searching ? t.loading : messages.common.itemFilter.noMatch} />
        ) : null}
        {list.length === 0 && !loading ? null : (
          <div className="list-box">
            <table className="shopfloor-receipt__table" style={rowNumberStyle(list.length)}>
              <colgroup>
                <col className="shopfloor-receipt__col-no" />
                <col />
                <col className="shopfloor-receipt__col-lots" />
                <col className="shopfloor-receipt__col-at" />
                <col className="shopfloor-receipt__col-go" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="shopfloor-receipt__no">
                    {t.columns.no}
                  </th>
                  <th scope="col">{t.columns.item}</th>
                  <th scope="col" className="shopfloor-receipt__num">
                    {t.columns.lots}
                  </th>
                  <th scope="col">{t.columns.issuedAt}</th>
                  <th scope="col" aria-hidden="true" />
                </tr>
              </thead>
              {loading && list.length === 0 ? <LoadingRows label={t.loading} columns={5} /> : null}
              {groups.map((group) => {
                const firstNo = firstNoOf.get(group.key) ?? 1;
                const requestedOn =
                  group.source.kind === 'request' ? group.source.requestedOn : null;
                return (
                  <tbody key={group.key}>
                    <tr className="shopfloor-receipt__group">
                      <th scope="rowgroup" colSpan={5}>
                        <span className="shopfloor-receipt__group-head">
                          <LineName line={lineOf(group.source)} />
                          <span className="shopfloor-receipt__group-meta">
                            {requestedOn === null ? null : (
                              <span>{t.requestedOn(requestedOn)}</span>
                            )}
                            <span>{t.groupCount(group.entries.length)}</span>
                          </span>
                        </span>
                      </th>
                    </tr>
                    {group.entries.map((entry, index) => {
                      const { no, code, more, lots } = factsOf(entry);
                      const partial = entry.kind === 'issue' && entry.partial;
                      const failure =
                        entry.kind === 'issue'
                          ? failures.find((each) => each.goodsIssueId === entry.issue.goodsIssueId)
                          : undefined;
                      const confirmed =
                        entry.kind === 'issue' ? confirmedOf(entry.issue.goodsIssueId) : 0;

                      return (
                        <tr
                          key={entry.key}
                          className="shopfloor-receipt__row-open"
                          onClick={() => {
                            onOpen(entry);
                          }}
                        >
                          <td className="shopfloor-receipt__no">{firstNo + index}</td>
                          <td className="shopfloor-receipt__item">
                            <button
                              type="button"
                              className="shopfloor-receipt__open"
                              aria-label={t.open(no)}
                            >
                              <span className="shopfloor-receipt__code">{code}</span>
                              {more > 0 || partial ? (
                                <span className="shopfloor-receipt__name">
                                  {partial ? (
                                    <span className="shopfloor-receipt__partial">{t.partial}</span>
                                  ) : null}
                                  {more > 0 ? t.moreItems(more) : null}
                                </span>
                              ) : null}
                              {failure === undefined ? null : (
                                <span className="shopfloor-receipt__refused">
                                  {`${failure.name}: ${failure.reason}`}
                                </span>
                              )}
                            </button>
                          </td>
                          <td className="shopfloor-receipt__num">
                            {lots === undefined ? (
                              '—'
                            ) : confirmed === 0 ? (
                              t.lotCount(lots)
                            ) : (
                              <LotProgress done={Math.min(confirmed, lots)} total={lots} />
                            )}
                          </td>
                          <td className="shopfloor-receipt__at">
                            <span>{plantMonthDay(entry.at)}</span>
                            <span>{plantClock(entry.at)}</span>
                          </td>
                          <td className="shopfloor-receipt__go">
                            <Icon name="chevron_right" size={20} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
          </div>
        )}
      </section>
      {!loading && error === null && all.length === 0 ? (
        <RefreshBar
          refreshing={refreshing}
          onRefresh={() => {
            void waiting.refetch();
            void arrivals?.refetch();
          }}
        />
      ) : null}
    </>
  );
};
