import { Button, Chip, type Column, EmptyState, Icon, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useFitColumns } from '../../patterns/column-fit';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { approvalTypeLabelOf } from './code-options';
import { LIST_PAGE_SIZES, type ListPageSize } from './filters';
import type { PageView } from './pagination';
import type { RouteView } from './types';

const t = messages.approvalRoute;

export const ActiveChip = ({ isActive }: { isActive: boolean }) => (
  <Chip variant="status" size="sm" status={isActive ? 'success' : 'idle'}>
    {isActive ? t.values.active : t.values.inactive}
  </Chip>
);

export const ROUTE_COLUMN_WIDTH = {
  businessUnit: '108px',
  stepCount: '84px',
  inProgressCount: '52px',
  status: '88px',
} as const;

export interface RouteListPaneProps {
  routes: RouteView[];
  isLoading: boolean;
  pageView: PageView;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: ListPageSize) => void;
  selectedRouteId: number | null;
  onSelect: (approvalRouteId: number) => void;
  businessUnitLabel: (businessUnitId: number | null) => string;
  loadError: ReactNode;
}

export const RouteListPane = ({
  routes,
  isLoading,
  pageView,
  pageMeta,
  onChangePage,
  onChangePageSize,
  selectedRouteId,
  onSelect,
  businessUnitLabel,
  loadError,
}: RouteListPaneProps) => {
  const baseColumns: Column<RouteView>[] = [
    {
      key: 'approvalTypeCode',
      align: 'center',
      header: t.fields.approvalTypeCode,
      render: (row) => (
        <button
          type="button"
          className="users-roles-row-pick"
          aria-label={t.actions.selectRow(
            approvalTypeLabelOf(row.approvalTypeCode),
            businessUnitLabel(row.businessUnitId),
          )}
          aria-current={row.approvalRouteId === selectedRouteId ? 'true' : undefined}
          onClick={() => {
            onSelect(row.approvalRouteId);
          }}
        >
          {approvalTypeLabelOf(row.approvalTypeCode)}
        </button>
      ),
    },
    {
      key: 'businessUnit',
      header: t.fields.businessUnit,
      width: ROUTE_COLUMN_WIDTH.businessUnit,
      render: (row) => businessUnitLabel(row.businessUnitId),
    },
    {
      key: 'stepCount',
      header: t.fields.stepCount,
      width: ROUTE_COLUMN_WIDTH.stepCount,
      align: 'end',
      render: (row) => (row.stepCount === 0 ? t.values.noSteps : String(row.stepCount)),
    },
    {
      key: 'inProgressCount',
      header: t.fields.inProgressCount,
      width: ROUTE_COLUMN_WIDTH.inProgressCount,
      align: 'end',
      render: (row) => String(row.inProgressCount),
    },
    {
      key: 'status',
      align: 'center',
      header: t.fields.status,
      width: ROUTE_COLUMN_WIDTH.status,
      render: (row) => <ActiveChip isActive={row.isActive} />,
    },
  ];
  const ordered = useColumnOrder('omf-mes:approval-route:columns:order', baseColumns);
  const resizable = useColumnWidths('omf-mes:approval-route:columns', ordered);
  const fit = useFitColumns(resizable.columns);

  const emptySlot: ReactNode = pageView.isBeyondLast ? (
    <EmptyState
      size="sm"
      live
      icon={
        <span className="inspection-standard-empty-icon">
          <Icon name="last_page" size={20} />
        </span>
      }
      title={t.empty.beyondLastTitle}
      description={t.empty.beyondLastDescription}
      action={
        <Button
          variant="outlined"
          onClick={() => {
            onChangePage(1);
          }}
        >
          {t.actions.goFirstPage}
        </Button>
      }
    />
  ) : (
    <EmptyState
      size="sm"
      live
      icon={
        <span className="inspection-standard-empty-icon">
          <Icon name="search_off" size={20} />
        </span>
      }
      title={t.empty.noResultTitle}
      description={t.empty.noResultDescription}
    />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.list}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div
        ref={fit.ref}
        className="users-roles-list inspection-queue-table"
        style={resizable.style}
        onClick={(event) => {
          const target = event.target;
          if (!(target instanceof Element)) return;
          if (target.closest('button, a, input, select, textarea') !== null) return;
          target
            .closest('tbody tr')
            ?.querySelector<HTMLButtonElement>('.users-roles-row-pick')
            ?.click();
        }}
      >
        <Table
          density="compact"
          columns={fit.columns}
          rows={routes}
          getRowId={(row) => String(row.approvalRouteId)}
          empty={emptySlot}
        />
      </div>
    );
  };

  return (
    <>
      <div className="users-roles-list-body">{listSlot()}</div>
      {pageMeta !== null && loadError === null && (
        <PageNav<ListPageSize>
          meta={pageMeta}
          sizes={LIST_PAGE_SIZES}
          buttonSize="md"
          onChangePage={onChangePage}
          onChangeSize={onChangePageSize}
        />
      )}
    </>
  );
};
