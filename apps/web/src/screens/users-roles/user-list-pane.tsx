import { Button, Chip, type Column, EmptyState, Icon, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';

import { UsageName } from '../../patterns/usage-chip';
import { hasAnyUserFilter } from './filters';
import type { ListPageSize } from './filters';
import type { PageView } from './pagination';
import type { AppUser, UserFilters } from './types';
import { EMPTY_USER_FILTERS } from './user-filter-bar';

const t = messages.usersRoles;

export interface UserListPaneProps {
  head?: ReactNode;
  users: AppUser[];
  isLoading: boolean;
  appliedFilters: UserFilters;
  onApplyFilters: (next: UserFilters) => void;
  departmentNameOf: (departmentId: number | null | undefined) => string;
  statusNameOf: (statusCode: string) => string;
  pageView: PageView;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  pageSizes?: readonly ListPageSize[];
  onChangePageSize?: (size: ListPageSize) => void;
  selectedAppUserId: number | null;
  onSelect: (appUserId: number) => void;
  loadError: ReactNode;
}

const STATUS_TONE: Record<string, 'success' | 'warning' | 'idle'> = {
  EMPLOYED: 'success',
  ON_LEAVE: 'warning',
  RESIGNED: 'idle',
};

const orEmptyMark = (value: string): string => (value === '' ? t.values.empty : value);

export const UserListPane = ({
  users,
  isLoading,
  appliedFilters,
  onApplyFilters,
  departmentNameOf,
  statusNameOf,
  pageView,
  pageMeta,
  onChangePage,
  pageSizes,
  onChangePageSize,
  selectedAppUserId,
  onSelect,
  loadError,
  head,
}: UserListPaneProps) => {
  const baseColumns: Column<AppUser>[] = [
    {
      key: 'loginId',
      header: t.user.fields.loginId,
      width: '160px',
      render: (row) => (
        <button
          type="button"
          className="users-roles-row-pick"
          aria-current={row.appUserId === selectedAppUserId ? 'true' : undefined}
          onClick={() => onSelect(row.appUserId)}
        >
          {row.loginId}
        </button>
      ),
    },
    {
      key: 'userName',
      header: t.user.fields.userName,
      render: (row) => <UsageName isActive={row.isActive}>{row.userName}</UsageName>,
    },
    {
      key: 'departmentId',
      header: t.user.fields.department,
      width: '140px',
      render: (row) => departmentNameOf(row.departmentId),
    },
    {
      key: 'statusCode',
      align: 'center',
      header: t.user.fields.status,
      width: '112px',
      render: (row) =>
        row.statusCode === '' ? (
          orEmptyMark('')
        ) : (
          <Chip variant="status" size="sm" status={STATUS_TONE[row.statusCode] ?? 'idle'}>
            {statusNameOf(row.statusCode)}
          </Chip>
        ),
    },
  ];
  const ordered = useColumnOrder('omf-mes:users-roles:columns:users:order', baseColumns);
  const resizable = useColumnWidths('omf-mes:users-roles:columns:users', ordered);
  const fit = useFitColumns(resizable.columns);

  const emptySlot = ((): ReactNode => {
    if (pageView.isBeyondLast) {
      return (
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
            <Button variant="outlined" onClick={() => onChangePage(1)}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    if (hasAnyUserFilter(appliedFilters)) {
      return (
        <EmptyState
          size="sm"
          live
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="search_off" size={20} />
            </span>
          }
          title={t.user.empty.noMatchTitle}
          description={t.user.empty.noMatchDescription}
          action={
            <Button variant="outlined" onClick={() => onApplyFilters(EMPTY_USER_FILTERS)}>
              {messages.common.reset}
            </Button>
          }
        />
      );
    }

    return (
      <EmptyState
        size="sm"
        live
        icon={
          <span className="inspection-standard-empty-icon">
            <Icon name="group" size={20} />
          </span>
        }
        title={t.user.empty.noneTitle}
        description={t.user.empty.noneDescription}
      />
    );
  })();

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.users}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <>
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
            rows={users}
            getRowId={(row) => String(row.appUserId)}
            empty={emptySlot}
          />
        </div>
      </>
    );
  };

  return (
    <section className="pane users-roles-list-pane" aria-label={t.panes.userList}>
      {head}
      <div className="users-roles-list-body">{listSlot()}</div>
      {pageMeta !== null && loadError === null && (
        <PageNav
          meta={pageMeta}
          sizes={pageSizes}
          buttonSize="md"
          onChangePage={onChangePage}
          onChangeSize={onChangePageSize}
        />
      )}
    </section>
  );
};
