import { AlertBanner, Icon, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { EmptyList, RefreshBar } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { LoadingRows } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { masterName } from '../../patterns/master-name';
import { ScanZone } from '../../patterns/scan-zone';
import type { ScanField } from '../../patterns/use-scan-field';
import {
  equipmentOptionsOf,
  filterOrders,
  itemOptionsOf,
  planDayOf,
  shortDay,
  splitOrders,
  type FilterOption,
  type OrderFilter,
  type WorkOrder,
} from './model';
import '../../patterns/filter-box.css';
import '../../patterns/list-box.css';

const t = messages.materialInput.list;

export interface ListNotice {
  variant: 'info' | 'error';
  title: string;
}

export interface OrderListProps {
  orders: UseQueryResult<WorkOrder[]>;
  equipmentField: ScanField;
  filter: OrderFilter;
  notice: ListNotice | null;
  onFilter: (filter: OrderFilter) => void;
  onShowAll: () => void;
  onOpen: (order: WorkOrder) => void;
}

export const equipmentNameOf = (order: WorkOrder): string =>
  masterName(
    { nameVi: order.plannedEquipmentNameVi },
    order.plannedEquipmentName ?? order.plannedEquipmentCode ?? '',
  );

const ALL = 'all';

const FilterSelect = ({
  label,
  allLabel,
  options,
  value,
  onChange,
}: {
  label: string;
  allLabel: string;
  options: readonly FilterOption[];
  value: number | null;
  onChange: (value: number | null) => void;
}) => (
  <Select
    aria-label={label}
    size="lg"
    value={value === null ? ALL : String(value)}
    onChange={(next) => {
      onChange(next === ALL ? null : Number(next));
    }}
    options={[
      { value: ALL, label: allLabel },
      ...options.map((option) => ({ value: String(option.id), label: option.label })),
    ]}
  />
);

export const OrderList = ({
  orders,
  equipmentField,
  filter,
  notice,
  onFilter,
  onShowAll,
  onOpen,
}: OrderListProps) => {
  const failureText = useLoadFailure();
  const [openNotStarted, setOpenNotStarted] = useState(false);

  const all = orders.data ?? [];
  const { started, notStarted } = splitOrders(filterOrders(all, filter));
  const filtered = filter.equipmentId !== null || filter.itemId !== null;

  const loading =
    orders.isPending || (orders.isSuccess && orders.isFetching && started.length === 0);

  return (
    <>
      <section className="minput__section" aria-label={t.heading}>
        <ScanZone field={equipmentField} label={t.scan} prompt={t.scanSub} />
        {notice === null ? null : (
          <AlertBanner variant={notice.variant} title={notice.title}>
            {filter.equipmentId === null ? null : (
              <Button variant="outlined" size="lg" onClick={onShowAll}>
                {t.showAll}
              </Button>
            )}
          </AlertBanner>
        )}

        {all.length === 0 && !loading ? null : (
          <div className="minput__filters filter-box">
            <FilterSelect
              label={t.filter.equipment}
              allLabel={t.filter.allEquipments}
              options={equipmentOptionsOf(all, equipmentNameOf)}
              value={filter.equipmentId}
              onChange={(equipmentId) => {
                onFilter({ ...filter, equipmentId });
              }}
            />
            <FilterSelect
              label={t.filter.item}
              allLabel={t.filter.allItems}
              options={itemOptionsOf(all)}
              value={filter.itemId}
              onChange={(itemId) => {
                onFilter({ ...filter, itemId });
              }}
            />
          </div>
        )}

        <h2 className="minput__title">
          {t.heading}
          {started.length === 0 ? null : <span className="minput__count">{started.length}</span>}
        </h2>
        {orders.isError ? (
          <FailureBanner variant="error" title={failureText(orders.error, t.loadFailed)} />
        ) : null}
        {!loading && orders.isSuccess && started.length === 0 ? (
          <EmptyList compact={filtered} text={filtered ? t.noMatch : t.none} />
        ) : null}

        {started.length === 0 && !loading ? null : (
          <OrderTable orders={started} loading={loading} onOpen={onOpen} />
        )}
        {notStarted.length === 0 ? null : (
          <button
            type="button"
            className="minput-table__fold"
            aria-expanded={openNotStarted}
            onClick={() => {
              setOpenNotStarted((open) => !open);
            }}
          >
            <Icon name={openNotStarted ? 'expand_less' : 'expand_more'} size={20} />
            {t.notStarted(notStarted.length)}
          </button>
        )}
        {openNotStarted && notStarted.length > 0 ? <OrderTable orders={notStarted} /> : null}
      </section>
      {orders.isSuccess && started.length === 0 && !filtered ? (
        <RefreshBar
          refreshing={orders.isFetching}
          onRefresh={() => {
            void orders.refetch();
          }}
        />
      ) : null}
    </>
  );
};

const OrderTable = ({
  orders,
  loading = false,
  onOpen,
}: {
  orders: readonly WorkOrder[];
  loading?: boolean;
  onOpen?: (order: WorkOrder) => void;
}) => (
  <div className="list-box">
    <table className="minput-table minput-table--orders">
      <colgroup>
        <col className="minput-table__col-line" />
        <col className="minput-table__col-day" />
        <col className="minput-table__col-shift" />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{t.columns.line}</th>
          <th scope="col">{t.columns.day}</th>
          <th scope="col">{t.columns.shift}</th>
          <th scope="col">{t.columns.product}</th>
        </tr>
      </thead>
      {loading ? <LoadingRows label={t.loading} columns={4} /> : null}
      <tbody>
        {orders.map((order) => (
          <tr
            key={order.workOrderId}
            className="minput-table__order"
            data-state={onOpen === undefined ? 'notStarted' : undefined}
            onClick={() => {
              onOpen?.(order);
            }}
          >
            <td>{lineNameOf(order)}</td>
            <td>{shortDay(planDayOf(order))}</td>
            <td>{order.plannedShift?.shiftName ?? ''}</td>
            <td>
              {onOpen === undefined ? (
                (order.itemCode ?? '')
              ) : (
                <button
                  type="button"
                  className="minput-table__open"
                  aria-label={t.open(order.workOrderNo)}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpen(order);
                  }}
                >
                  {order.itemCode ?? ''}
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const lineNameOf = (order: WorkOrder): string => {
  const line = order.productionLine;

  return line == null ? '' : masterName({ nameVi: line.nameVi }, line.lineName);
};
