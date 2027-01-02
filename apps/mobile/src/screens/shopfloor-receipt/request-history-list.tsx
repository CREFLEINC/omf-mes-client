import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Fragment, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { LoadingRows } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { formatPackQty } from '../../patterns/package-qty';
import { rowNumberStyle } from '../../patterns/row-number';
import { dueDayTextOf, leadNameOf } from '../material-picking/order-list';
import type { PickingItem, PickingOrder } from '../material-picking/picking';
import { usePickingOrder } from '../material-picking/queries';
import { itemStateOf, missingFirst, requestTallyOf, splitItems } from './request-history';
import { groupOrdersByPlace, placeOfOrder } from './request-lines';
import '../material-picking/screen.css';
import '../../patterns/list-box.css';
import './screen.css';

const t = messages.shopfloorReceipt.requestHistory;

const QtyHeads = () => (
  <>
    <th scope="col">{t.columns.requested}</th>
    <th scope="col">{t.columns.issued}</th>
    <th scope="col">{t.columns.received}</th>
  </>
);

export const RequestTable = ({
  orders,
  warehouseCode,
  loading,
  onChoose,
}: {
  orders: readonly PickingOrder[];
  warehouseCode: string | null;
  loading: boolean;
  onChoose: (order: PickingOrder) => void;
}) => {
  const groups = missingFirst(groupOrdersByPlace(orders, warehouseCode));
  const numbered = groups.flatMap((group) => group.orders);

  return (
    <div className="list-box">
      <table className="pick-table request-history" style={rowNumberStyle(orders.length)}>
        <thead>
          <tr>
            <th scope="col" className="pick-table__no">
              {t.columns.no}
            </th>
            <th scope="col">{t.columns.request}</th>
            <QtyHeads />
            <th scope="col" aria-hidden="true" />
          </tr>
        </thead>
        {loading ? <LoadingRows label={t.loading} columns={6} /> : null}
        {groups.map(({ place, orders: own }) => (
          <tbody key={place}>
            <tr className="pick-table__group">
              <th scope="rowgroup" colSpan={6}>
                <span className="pick-table__group-head">
                  <span>{place}</span>
                  <span className="pick-table__group-meta">{t.groupCount(own.length)}</span>
                </span>
              </th>
            </tr>
            {own.map((order) => {
              const { requested, sent, received, state, left } = requestTallyOf(order);

              return (
                <tr
                  key={order.pickingOrderId}
                  className="pick-table__row-open"
                  data-state={state}
                  onClick={() => {
                    onChoose(order);
                  }}
                >
                  <td className="pick-table__no">{numbered.indexOf(order) + 1}</td>
                  <td className="pick-table__item">
                    <button type="button" className="pick-table__open">
                      <span className="request-history__name">
                        <strong>{leadNameOf(order)}</strong>
                        <small>{dueDayTextOf(order)}</small>
                      </span>
                      <span className="request-history__state">{t.states[state](left)}</span>
                    </button>
                  </td>
                  <td className="pick-table__num">{requested}</td>
                  <td className="pick-table__num">{sent}</td>
                  <td className="pick-table__num request-history__received">{received}</td>
                  <td className="pick-table__go">
                    <Icon name="chevron_right" size={20} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
};

const ItemRow = ({ item, no }: { item: PickingItem; no: number }) => (
  <tr data-state={itemStateOf(item)}>
    <td className="pick-table__no">{no}</td>
    <td className="pick-table__item">
      <span className="pick-table__code">{item.itemCode}</span>
      <FitName className="request-history__item" text={item.itemName} min={10} lines={1} plain />
    </td>
    <td className="pick-table__num">{formatPackQty(item.requestedQty)}</td>
    <td className="pick-table__num">{formatPackQty(item.issuedQty ?? 0)}</td>
    <td className="pick-table__num">
      <span className="request-history__received">{formatPackQty(item.receivedQty ?? 0)}</span>
      <small>{item.uomCode}</small>
    </td>
  </tr>
);

export const RequestHistoryDetail = ({
  order,
  warehouseCode,
  onClose,
}: {
  order: PickingOrder;
  warehouseCode: string | null;
  onClose: () => void;
}) => {
  const failureText = useLoadFailure();
  const [unsentOpen, setUnsentOpen] = useState(false);
  const detail = usePickingOrder(order.pickingOrderId);
  const { sent, unsent } = splitItems(detail.data?.items ?? []);
  const missing = sent.filter((item) => itemStateOf(item) === 'notReceived').length;

  useBackStep(true, onClose);

  return (
    <section className="picking-out__section" aria-label={leadNameOf(order)}>
      <div className="request-history__head">
        <h2 className="request-history__title">{leadNameOf(order)}</h2>
        <p>
          <span>{placeOfOrder(order, warehouseCode)}</span>
          <span>{dueDayTextOf(order)}</span>
        </p>
      </div>
      {detail.isError ? (
        <FailureBanner variant="error" title={failureText(detail.error, t.loadFailed)} />
      ) : null}
      {detail.isSuccess ? (
        <div className="picking-out__title-row">
          <h2 className="picking-out__title">{t.received(sent.length - missing, sent.length)}</h2>
          {missing === 0 ? null : (
            <span className="request-history__missing">{t.states.notReceived(missing)}</span>
          )}
        </div>
      ) : null}
      {detail.isSuccess && sent.length === 0 ? <EmptyList compact text={t.noneIssued} /> : null}
      {detail.isPending || sent.length > 0 || unsentOpen ? (
        <div className="list-box">
          <table
            className="pick-table request-history request-history--items"
            style={rowNumberStyle(sent.length + unsent.length)}
          >
            <thead>
              <tr>
                <th scope="col" className="pick-table__no">
                  {t.columns.no}
                </th>
                <th scope="col">{t.columns.item}</th>
                <QtyHeads />
              </tr>
            </thead>
            {detail.isPending ? <LoadingRows label={t.loading} columns={5} /> : null}
            <tbody>
              {[...sent, ...(unsentOpen ? unsent : [])].map((item, index) => (
                <Fragment key={item.itemId}>
                  <ItemRow item={item} no={index + 1} />
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {unsent.length === 0 ? null : (
        <Button
          variant="outlined"
          size="md"
          className="picking-out__wide"
          aria-expanded={unsentOpen}
          onClick={() => {
            setUnsentOpen(!unsentOpen);
          }}
        >
          {t.unsentToggle(unsent.length, unsentOpen)}
        </Button>
      )}
    </section>
  );
};
