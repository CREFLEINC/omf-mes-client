import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';

import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useLoadFailure } from '../../patterns/load-failure';
import { rowNumberStyle } from '../../patterns/row-number';
import { groupOrdersByWarehouse, type ListScope, type PickingOrder } from './model';

const t = messages.productionIssue.list;

export interface OrderListProps {
  scope: ListScope;
  orders: UseQueryResult<PickingOrder[]>;
  nameOf: (warehouseId: number) => string | undefined;
  /** 연결 없는 기기에서 고른 창고 — null 이면 전체. */
  chosenWarehouseId: number | null;
  onChooseWarehouse: (warehouseId: number | null) => void;
  onOpen: (pickingOrderId: number) => void;
}

/**
 * 지시서 고르기(FR-020a) — 기기 창고 연결을 따른다. 생산 창고가 연결된 기기는 그 창고 지시서만, 연결이 없으면 창고별로
 * 묶고 맨 위에 창고 고르기(고른 창고는 이 기기에 기억), 자재창고가 연결된 기기는 안내만.
 */
export const OrderList = ({
  scope,
  orders,
  nameOf,
  chosenWarehouseId,
  onChooseWarehouse,
  onOpen,
}: OrderListProps) => {
  const failureText = useLoadFailure();

  if (scope.kind === 'notProduction') {
    return (
      <section className="pissue__section">
        <AlertBanner variant="info" title={t.notProductionTitle}>
          {t.notProductionBody(scope.warehouseName)}
        </AlertBanner>
      </section>
    );
  }

  const all = orders.data ?? [];
  const groups = groupOrdersByWarehouse(all, nameOf);
  const shown =
    scope.kind === 'all' && chosenWarehouseId !== null
      ? groups.filter((group) => group.warehouseId === chosenWarehouseId)
      : groups;

  return (
    <section className="pissue__section" aria-label={t.heading}>
      {/* 창고는 앱바에 있다 — 「기기 창고, …, 지시서 n」 문장 대신 자재 출고·피킹처럼 제목과 건수만(PDA 최근 화면 정돈). */}
      <h2 className="pissue__title">
        {t.heading}
        {all.length === 0 ? null : <span className="pissue__count">{all.length}</span>}
      </h2>
      {scope.kind === 'all' && orders.isSuccess ? (
        <>
          <div className="pissue__chips" role="group" aria-label={t.chooseWarehouse}>
            <Button
              /* 고른 창고는 채움으로(시안 ① · 실제 앱 확인 T-4). */
              variant={chosenWarehouseId === null ? 'filled' : 'outlined'}
              size="lg"
              aria-pressed={chosenWarehouseId === null}
              onClick={() => {
                onChooseWarehouse(null);
              }}
            >
              {t.all(all.length)}
            </Button>
            {groups.map((group) => (
              <Button
                key={group.warehouseId}
                variant={chosenWarehouseId === group.warehouseId ? 'filled' : 'outlined'}
                size="lg"
                aria-pressed={chosenWarehouseId === group.warehouseId}
                onClick={() => {
                  onChooseWarehouse(group.warehouseId);
                }}
              >
                {t.warehouseChip(group.warehouseName, group.orders.length)}
              </Button>
            ))}
          </div>
          <p className="pissue__note">{t.noDeviceWarehouse}</p>
        </>
      ) : null}

      {orders.isPending || scope.kind === 'loading' ? <p role="status">{t.loading}</p> : null}
      {orders.isError ? (
        <FailureBanner variant="error" title={failureText(orders.error, t.loadFailed)} />
      ) : null}
      {orders.isSuccess && shown.length === 0 ? (
        <AlertBanner variant="info" title={t.none} />
      ) : null}

      {shown.map((group) => (
        <div key={group.warehouseId} className="pissue__group">
          {scope.kind === 'all' ? (
            <h3 className="pissue__group-name">{group.warehouseName}</h3>
          ) : null}
          <OrderTable orders={group.orders} onOpen={onOpen} />
        </div>
      ))}
    </section>
  );
};

/**
 * 지시서 표 — 자재 출고·피킹과 같은 번호 표(No · W/O · 자재 수 · 피킹한 LOT 수 · ›). 카드마다 붉은 「LOT 통째」 칩 · 쉼표로
 * 늘어놓은 문장을 세우던 것을 걷었다(PDA 최근 화면 정돈 2026-12-10). 줄을 누르면 그 지시서를 연다.
 */
const OrderTable = ({
  orders,
  onOpen,
}: {
  orders: PickingOrder[];
  onOpen: (pickingOrderId: number) => void;
}) => (
  <div className="pissue-table__box">
    <table className="pissue-table" style={rowNumberStyle(orders.length)}>
      <colgroup>
        <col className="pissue-table__col-no" />
        <col />
        <col className="pissue-table__col-count" />
        <col className="pissue-table__col-picked" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="pissue-table__mark">
            {t.columns.no}
          </th>
          <th scope="col">{t.columns.workOrder}</th>
          <th scope="col" className="pissue-table__num">
            {t.columns.items}
          </th>
          <th scope="col" className="pissue-table__num">
            {t.columns.picked}
          </th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order, index) => (
          <tr
            key={order.pickingOrderId}
            className="pissue-table__order"
            onClick={() => {
              onOpen(order.pickingOrderId);
            }}
          >
            <td className="pissue-table__mark">{index + 1}</td>
            <td className="pissue-table__name">
              <button
                type="button"
                className="pissue-table__open"
                aria-label={t.open(order.pickingOrderNo, order.workOrderNo ?? '')}
                onClick={(event) => {
                  event.stopPropagation();
                  onOpen(order.pickingOrderId);
                }}
              >
                <FitName
                  className="pissue-table__wo"
                  text={order.workOrderNo ?? order.pickingOrderNo}
                  min={11}
                  lines={1}
                  whole
                  plain
                />
              </button>
            </td>
            <td className="pissue-table__num">{order.itemCount ?? ''}</td>
            <td className="pissue-table__num pissue-table__go">
              <span>{order.pickedLotCount ?? 0}</span>
              <Icon name="chevron_right" size={20} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
