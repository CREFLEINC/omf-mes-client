import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { EmptyList, RefreshBar } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { useListRefresh } from '../../patterns/list-refresh';
import { LoadingRows } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { useItemLabels } from '../../patterns/masters';
import { plantShortDateTime } from '../../patterns/plant-time';
import { rowNumberStyle } from '../../patterns/row-number';
import { planHeadOf } from '../production-issue/model';
import type { UnfinishedTransfer, useUnfinishedTransfers } from '../stock-transfer/queries';
import { useRemainingLines, useWaitingIssues } from './queries';
import { groupWaitingByDay, waitingEntriesOf, type WaitingEntry } from './waiting';
import '../../patterns/list-box.css';

const t = messages.shopfloorReceipt.waiting;

export const WaitingIssueList = ({
  warehouseId,
  isQueued,
  arrivals,
  transfers,
  warehouseCodeOf,
  onOpen,
  onCancelReceipt,
}: {
  warehouseId: number | 'plant';
  isQueued: (goodsIssueId: number) => boolean;
  arrivals: Pick<
    ReturnType<typeof useUnfinishedTransfers>,
    'isPending' | 'error' | 'isFetching' | 'refetch'
  > | null;
  transfers: readonly UnfinishedTransfer[];
  warehouseCodeOf: (warehouseId: number) => string | undefined;
  onOpen: (entry: WaitingEntry) => void;
  onCancelReceipt: () => void;
}) => {
  const failureText = useLoadFailure();
  const waiting = useWaitingIssues(warehouseId);
  const quiet = useListRefresh({
    isPending: waiting.isPending,
    refetch: (options) => Promise.all([waiting.refetch(options), arrivals?.refetch(options)]),
  });
  const list = waitingEntriesOf(
    (waiting.data?.issues ?? []).filter((issue) => !isQueued(issue.goodsIssueId)),
    waiting.data?.partialIds ?? new Set(),
    waiting.isPending ? [] : transfers,
  );
  const remaining = useRemainingLines([...(waiting.data?.partialIds ?? [])]);
  const leadItems = useItemLabels(
    [...transfers.map((each) => each.lines), ...remaining.values()].flatMap((lines) =>
      lines.slice(0, 1).map((line) => line.itemId),
    ),
  );
  const leadOf = (lines: readonly { itemId: number }[]) => ({
    code: lines[0] === undefined ? undefined : leadItems.get(lines[0].itemId)?.itemCode,
    more: Math.max(0, new Set(lines.map((line) => line.itemId)).size - 1),
    lots: lines.length,
  });
  const loading = waiting.isPending || arrivals?.isPending === true;
  const refreshing = !quiet && (waiting.isFetching || arrivals?.isFetching === true);
  const error = waiting.error ?? arrivals?.error ?? null;
  const groups = groupWaitingByDay(list);
  const firstNoOf = new Map<string | null, number>();
  groups.reduce((before, group) => {
    firstNoOf.set(group.day, before);
    return before + group.entries.length;
  }, 1);

  const factsOf = (
    entry: WaitingEntry,
  ): { no: string; code: string; more: number; lots: number | undefined; tag: string | null } => {
    if (entry.kind === 'issue') {
      const { goodsIssueId, goodsIssueNo, leadItem, itemCount, lotCount } = entry.issue;
      const left = remaining.get(goodsIssueId);

      if (left !== undefined && left.length > 0) {
        const lead = leadOf(left);

        return { ...lead, no: goodsIssueNo, code: lead.code ?? goodsIssueNo, tag: null };
      }

      return {
        no: goodsIssueNo,
        code: leadItem?.itemCode ?? goodsIssueNo,
        more: leadItem ? Math.max(0, (itemCount ?? 0) - 1) : 0,
        lots: lotCount,
        tag: null,
      };
    }

    const { transfer, lines } = entry.found;
    const lead = leadOf(lines);

    return {
      ...lead,
      no: transfer.stockTransferNo,
      code: lead.code ?? transfer.stockTransferNo,
      tag: t.transferFrom(warehouseCodeOf(transfer.fromWarehouseId) ?? ''),
    };
  };

  return (
    <>
      <section className="shopfloor-receipt__waiting" aria-label={t.title}>
        <div className="shopfloor-receipt__waiting-head">
          <h2 className="shopfloor-receipt__waiting-title">
            {t.title}
            {list.length === 0 ? null : <span>{list.length}</span>}
          </h2>
          <Button variant="outlined" size="md" onClick={onCancelReceipt}>
            {messages.shopfloorReceipt.receiptCancel.open}
          </Button>
        </div>
        {error === null ? null : (
          <FailureBanner variant="error" title={failureText(error, t.loadFailed)} />
        )}
        {!loading && error === null && list.length === 0 ? (
          <EmptyList text={refreshing ? t.loading : t.none} />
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
                const firstNo = firstNoOf.get(group.day) ?? 1;
                return (
                  <tbody key={group.day ?? ''}>
                    <tr className="shopfloor-receipt__group">
                      <th scope="rowgroup" colSpan={5}>
                        <span className="shopfloor-receipt__group-head">
                          <span>
                            {group.day === null
                              ? ''
                              : planHeadOf({ day: group.day, shift: null }).title}
                          </span>
                          <span className="shopfloor-receipt__group-meta">
                            <span>{t.groupCount(group.entries.length)}</span>
                          </span>
                        </span>
                      </th>
                    </tr>
                    {group.entries.map((entry, index) => {
                      const { no, code, more, lots, tag } = factsOf(entry);
                      const partial = entry.kind === 'issue' && entry.partial;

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
                              {more > 0 || partial || tag !== null ? (
                                <span className="shopfloor-receipt__name">
                                  {partial ? (
                                    <span className="shopfloor-receipt__partial">{t.partial}</span>
                                  ) : null}
                                  {[tag, more > 0 ? t.moreItems(more) : null]
                                    .filter((text) => text !== null)
                                    .join(' ')}
                                </span>
                              ) : null}
                            </button>
                          </td>
                          <td className="shopfloor-receipt__num">
                            {lots === undefined ? '—' : t.lotCount(lots)}
                          </td>
                          <td className="shopfloor-receipt__at">{plantShortDateTime(entry.at)}</td>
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
      {!loading && error === null && list.length === 0 ? (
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
