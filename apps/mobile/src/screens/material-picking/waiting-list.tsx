import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { ListLoading } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { destinationOf, dueDayOf, groupOrdersByDue } from './order-groups';
import type { PickingOrder } from './picking';
import { usePrefetchPickingOrder } from './queries';
import '../../patterns/list-box.css';

const t = messages.materialPicking;

interface WaitingListProps {
  orders: UseQueryResult<PickingOrder[]>;
  only: ReadonlySet<number> | null;
  scanPostEntry: ReactNode;
  onChoose: (pickingOrderId: number) => void;
  onCancelIssue: () => void;
}

export const WaitingList = ({
  orders,
  only,
  scanPostEntry,
  onChoose,
  onCancelIssue,
}: WaitingListProps) => {
  const failureText = useLoadFailure();
  const rows = groupOrdersByDue(
    (orders.data ?? []).filter((order) => only === null || only.has(order.pickingOrderId)),
  ).flatMap((group) => group.orders);
  const loading = orders.isPending || (orders.isFetching && rows.length === 0);
  usePrefetchPickingOrder(rows[0]?.pickingOrderId ?? null);

  return (
    <section className="picking-out__section">
      <div className="picking-out__title-row">
        <h2 className="picking-out__title">
          {loading ? t.issueScreen.waitingLegend : t.issueScreen.waiting(rows.length)}
        </h2>
        <Button
          variant="outlined"
          size="sm"
          trailingIcon={<Icon name="chevron_right" size={18} />}
          onClick={onCancelIssue}
        >
          {t.issueCancel.open}
        </Button>
      </div>
      {scanPostEntry}
      {loading ? <ListLoading label={t.issueScreen.loading} /> : null}
      {orders.isError ? (
        <FailureBanner
          variant="error"
          title={failureText(orders.error, t.issueScreen.loadFailed)}
        />
      ) : null}
      {orders.isSuccess && rows.length === 0 && !loading ? (
        <EmptyList text={t.issueScreen.none} />
      ) : null}
      <ul className="list-box list-box--rows waiting-list">
        {rows.map((order) => (
          <li key={order.pickingOrderId}>
            <button
              type="button"
              onClick={() => {
                onChoose(order.pickingOrderId);
              }}
            >
              <span>
                <strong>{destinationOf(order, t.orders.toWorkOrder)}</strong>
                <small>
                  {t.issueScreen.request(dueDayOf(order)?.slice(5) ?? null, order.itemCount)}
                </small>
              </span>
              <strong>{t.issueScreen.count(order.waitingLotCount)}</strong>
              <Icon name="chevron_right" size={20} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
