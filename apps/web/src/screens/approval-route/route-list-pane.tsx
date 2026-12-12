import { Button, Chip, type Column, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable, useInListTable } from '../../patterns/list-table';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import type { StatusWord } from '../../patterns/status-words';
import { approvalTypeLabelOf } from './code-options';
import { LIST_PAGE_SIZES, type ListPageSize } from './filters';
import type { PageView } from './pagination';
import type { RouteView } from './types';

const t = messages.approvalRoute;

export const ACTIVE_WORDS: Record<'active' | 'inactive', StatusWord> = {
  active: 'On',
  inactive: 'Off',
};

export const ActiveChip = ({ isActive }: { isActive: boolean }) => {
  const inTable = useInListTable();
  const state = isActive ? 'active' : 'inactive';

  return (
    <Chip variant="status" size="sm" status={isActive ? 'success' : 'idle'}>
      {inTable ? ACTIVE_WORDS[state] : t.values[state]}
    </Chip>
  );
};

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
  const columns: Column<RouteView>[] = [
    {
      key: 'approvalTypeCode',
      align: 'center',
      header: t.fields.approvalTypeCode,
      render: (row) => approvalTypeLabelOf(row.approvalTypeCode),
    },
    {
      key: 'businessUnit',
      header: t.fields.businessUnit,
      width: ROUTE_COLUMN_WIDTH.businessUnit,
      render: (row) => {
        const businessUnit = businessUnitLabel(row.businessUnitId);
        return (
          <CutHint className="cut-hint-text" text={businessUnit}>
            {businessUnit}
          </CutHint>
        );
      },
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
      <ListTable
        label={t.panes.list}
        storageKey="omf-mes:approval-route:columns"
        scrollX={false}
        columns={columns}
        rows={routes}
        getRowId={(row) => String(row.approvalRouteId)}
        pick={{
          currentId: selectedRouteId === null ? null : String(selectedRouteId),
          onPick: (row) => {
            onSelect(row.approvalRouteId);
          },
          label: (row) =>
            t.actions.selectRow(
              approvalTypeLabelOf(row.approvalTypeCode),
              businessUnitLabel(row.businessUnitId),
            ),
        }}
        empty={emptySlot}
      />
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
