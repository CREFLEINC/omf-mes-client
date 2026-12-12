import { Button, Chip, type Column, EmptyState, Icon, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';

import { hasAnyRoleFilter, type ListPageSize } from './filters';
import type { PageView } from './pagination';
import { EMPTY_ROLE_FILTERS } from './role-filter-bar';
import type { Role, RoleFilters } from './types';

const t = messages.usersRoles;

export interface RoleListPaneProps {
  head?: ReactNode;
  roles: Role[];
  isLoading: boolean;
  appliedFilters: RoleFilters;
  onApplyFilters: (next: RoleFilters) => void;
  pageView: PageView;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  pageSizes?: readonly ListPageSize[];
  onChangePageSize?: (size: ListPageSize) => void;
  selectedRoleId: number | null;
  onSelect: (roleId: number) => void;
  loadError: ReactNode;
}

export const RoleListPane = ({
  roles,
  isLoading,
  appliedFilters,
  onApplyFilters,
  pageView,
  pageMeta,
  onChangePage,
  pageSizes,
  onChangePageSize,
  selectedRoleId,
  onSelect,
  loadError,
  head,
}: RoleListPaneProps) => {
  const baseColumns: Column<Role>[] = [
    {
      key: 'roleCode',
      header: t.role.fields.roleCode,
      width: '176px',
      render: (row) => (
        <button
          type="button"
          className="users-roles-row-pick"
          aria-current={row.roleId === selectedRoleId ? 'true' : undefined}
          onClick={() => onSelect(row.roleId)}
        >
          {row.roleCode}
        </button>
      ),
    },
    {
      key: 'roleName',
      header: t.role.fields.roleName,
      render: (row) => row.roleName,
    },
    {
      key: 'isActive',
      align: 'center',
      header: t.role.fields.status,
      width: '112px',
      render: (row) => (
        <Chip variant="status" size="sm" status={row.isActive ? 'success' : 'idle'}>
          {row.isActive ? t.values.active : t.values.inactive}
        </Chip>
      ),
    },
  ];
  const ordered = useColumnOrder('omf-mes:users-roles:columns:roles:order', baseColumns);
  const resizable = useColumnWidths('omf-mes:users-roles:columns:roles', ordered);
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

    if (hasAnyRoleFilter(appliedFilters)) {
      return (
        <EmptyState
          size="sm"
          live
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="search_off" size={20} />
            </span>
          }
          title={t.role.empty.noMatchTitle}
          description={t.role.empty.noMatchDescription}
          action={
            <Button variant="outlined" onClick={() => onApplyFilters(EMPTY_ROLE_FILTERS)}>
              {t.filters.roleReset}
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
            <Icon name="badge" size={20} />
          </span>
        }
        title={t.role.empty.noneTitle}
        description={t.role.empty.noneDescription}
      />
    );
  })();

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.roles}>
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
          rows={roles}
          getRowId={(row) => String(row.roleId)}
          empty={emptySlot}
        />
      </div>
    );
  };

  return (
    <section className="pane users-roles-list-pane" aria-label={t.panes.roleList}>
      {head}
      <div className="users-roles-list-body">{listSlot()}</div>
      {pageMeta !== null && (loadError === null || loadError === undefined) && (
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
