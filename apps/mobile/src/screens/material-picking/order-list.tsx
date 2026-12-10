import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';

import { displayNameOf, type CodeValue } from '../../patterns/code-values';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { rowNumberStyle } from '../../patterns/row-number';
import type { PickingOrder } from './picking';

const t = messages.materialPicking;

export interface PickingOrderListProps {
  orders: UseQueryResult<PickingOrder[]>;
  /* 목록이 현장이 먼저 보고 고르는 자리다. 코드를 그대로 보이면 거기서 영문을 읽는다. */
  pickingTypes: CodeValue[];
  onChoose: (pickingOrderId: number) => void;
}

/**
 * 집을 지시를 고르는 자리 — 한 줄 표(No · 지시 번호 · 유형 · ›, 사용자 결정 2026-12-02 시안 B). 카드를 줄마다 세우던
 * 것을 걷었다. 줄을 누르면 그 지시를 연다.
 *
 * 확인하지 못한 것을 없는 것으로 말하지 않는다 - 조회가 실패한 것과 받은 지시가 없는 것은
 * 현장에서 할 일이 다르다.
 */
export const PickingOrderList = ({ orders, pickingTypes, onChoose }: PickingOrderListProps) => {
  const failureText = useLoadFailure();
  const list = orders.data ?? [];

  return (
    <section className="picking-out__section">
      <h2 className="picking-out__title">
        {t.orders.legend}
        {list.length === 0 ? null : <span className="picking-out__count">{list.length}</span>}
      </h2>
      {orders.isPending ? <p role="status">{t.orders.loading}</p> : null}
      {orders.isError ? (
        <FailureBanner variant="error" title={failureText(orders.error, t.orders.loadFailed)} />
      ) : null}
      {orders.isSuccess && orders.data.length === 0 ? (
        <AlertBanner variant="info" title={t.orders.none} />
      ) : null}
      {list.length === 0 ? null : (
        <div className="pick-table__box">
          <table className="pick-table" style={rowNumberStyle(list.length)}>
            <colgroup>
              <col className="pick-table__col-no" />
              <col />
              <col className="pick-table__col-type" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="pick-table__no">
                  {t.orders.columns.no}
                </th>
                <th scope="col">{t.orders.columns.order}</th>
                <th scope="col">{t.orders.columns.type}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((order, index) => (
                /*
                 * 줄 어디를 눌러도 그 지시를 연다(사용자 지시 2026-12-11). 단추의 눌림(키보드 포함)도 줄로 올라와 한 번만 연다.
                 */
                <tr
                  key={order.pickingOrderId}
                  className="pick-table__row-open"
                  onClick={() => {
                    onChoose(order.pickingOrderId);
                  }}
                >
                  <td className="pick-table__no">{index + 1}</td>
                  <td className="pick-table__item">
                    <button
                      type="button"
                      className="pick-table__open"
                      aria-label={t.orders.open(order.pickingOrderNo)}
                    >
                      <span className="pick-table__code">{order.pickingOrderNo}</span>
                    </button>
                  </td>
                  <td className="pick-table__type">
                    <span>{displayNameOf(pickingTypes, order.pickingTypeCode)}</span>
                    <Icon name="chevron_right" size={20} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
