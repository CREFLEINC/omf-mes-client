import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { useLoadFailure } from '../../patterns/load-failure';
import { destinationOf, groupOrdersByDue } from './order-groups';
import { matchesOrder, OrderTable } from './order-list';
import type { PickingOrder } from './picking';
import { usePrefetchPickingOrder } from './queries';

const t = messages.materialPicking;

interface WaitingListProps {
  orders: UseQueryResult<PickingOrder[]>;
  only: ReadonlySet<number> | null;
  scannedOf: (pickingOrderId: number) => number;
  scanPostEntry: ReactNode;
  onChoose: (pickingOrderId: number) => void;
  onCancelIssue: () => void;
  onScan: (code: string) => void;
}

export const WaitingList = ({
  orders,
  only,
  scannedOf,
  scanPostEntry,
  onChoose,
  onCancelIssue,
  onScan,
}: WaitingListProps) => {
  const failureText = useLoadFailure();
  const [term, setTerm] = useState<string | null>(null);
  const needle = term?.trim().toLowerCase() ?? '';
  const waiting = (orders.data ?? []).filter(
    (order) => only === null || only.has(order.pickingOrderId),
  );
  const shown = waiting.filter((order) => matchesOrder(order, needle));
  const loading = orders.isPending || (orders.isFetching && waiting.length === 0);
  usePrefetchPickingOrder(groupOrdersByDue(shown)[0]?.orders[0]?.pickingOrderId ?? null);

  return (
    <section className="picking-out__section">
      <div className="picking-out__title-row">
        <h2 className="picking-out__title">
          {t.issueScreen.waitingLegend}
          {waiting.length === 0 ? null : <span className="picking-out__count">{shown.length}</span>}
        </h2>
        <span className="picking-out__title-actions">
          <Button
            variant="outlined"
            size="sm"
            trailingIcon={<Icon name="chevron_right" size={18} />}
            onClick={onCancelIssue}
          >
            {t.issueCancel.open}
          </Button>
          {waiting.length === 0 && !loading ? null : (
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
          placeholder={t.orders.search}
          label={t.orders.search}
        />
      )}
      {scanPostEntry}
      {orders.isError ? (
        <FailureBanner
          variant="error"
          title={failureText(orders.error, t.issueScreen.loadFailed)}
        />
      ) : null}
      {orders.isSuccess && waiting.length === 0 && !loading ? (
        <EmptyList text={t.issueScreen.none} />
      ) : null}
      {waiting.length > 0 && shown.length === 0 ? (
        <EmptyList compact text={messages.common.itemFilter.noMatch} />
      ) : null}
      {shown.length === 0 && !loading ? null : (
        <OrderTable
          orders={shown}
          loading={loading}
          toLabel={t.issueScreen.to}
          progressOf={(order) => {
            const total = order.waitingLotCount;
            if (total === 0) return null;
            const done = Math.min(scannedOf(order.pickingOrderId), total);
            return { done, total, label: t.issueScreen.scanned(done, total) };
          }}
          nameOf={(order) =>
            t.issueScreen.open(destinationOf(order, t.orders.toWorkOrder), order.pickingOrderNo)
          }
          onChoose={onChoose}
        />
      )}
    </section>
  );
};
