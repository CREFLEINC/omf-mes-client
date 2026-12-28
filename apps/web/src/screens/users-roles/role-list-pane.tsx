import { Button, Chip, type Column, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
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
  const columns: Column<Role>[] = [
    {
      key: 'roleCode',
      header: t.role.fields.roleCode,
      width: '176px',
      align: 'center',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.roleCode}>
          {row.roleCode}
        </CutHint>
      ),
    },
    {
      key: 'roleName',
      header: t.role.fields.roleName,
      render: (row) => (
        <CutHint className="cut-hint-text" text={messages.roleNames[row.roleCode] ?? row.roleName}>
          {messages.roleNames[row.roleCode] ?? row.roleName}
        </CutHint>
      ),
    },
    {
      key: 'isActive',
      header: t.role.fields.status,
      width: '112px',
      align: 'center',
      render: (row) => (
        <Chip variant="status" size="sm" status={row.isActive ? 'success' : 'idle'}>
          {row.isActive ? t.values.active : t.values.inactive}
        </Chip>
      ),
    },
  ];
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
      <ListTable
        label={t.panes.roleList}
        storageKey="omf-mes:users-roles:columns:roles"
        scrollX={false}
        columns={columns}
        rows={roles}
        getRowId={(row) => String(row.roleId)}
        pick={{
          currentId: selectedRoleId === null ? null : String(selectedRoleId),
          onPick: (row) => onSelect(row.roleId),
        }}
        empty={emptySlot}
      />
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
