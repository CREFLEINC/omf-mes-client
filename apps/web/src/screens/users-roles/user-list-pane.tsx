import { Button, Chip, type Column, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { SERVER_STATUS_WORDS, statusWord } from '../../patterns/status-words';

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
  const columns: Column<AppUser>[] = [
    {
      key: 'loginId',
      header: t.user.fields.loginId,
      width: '160px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.loginId}>
          {row.loginId}
        </CutHint>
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
      render: (row) => {
        const department = departmentNameOf(row.departmentId);
        return (
          <CutHint className="cut-hint-text" text={department}>
            {department}
          </CutHint>
        );
      },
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
            {statusWord(
              SERVER_STATUS_WORDS.APP_USER_STATUS,
              row.statusCode,
              statusNameOf(row.statusCode),
            )}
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
      <ListTable
        label={t.panes.userList}
        storageKey="omf-mes:users-roles:columns:users"
        scrollX={false}
        columns={columns}
        rows={users}
        getRowId={(row) => String(row.appUserId)}
        pick={{
          currentId: selectedAppUserId === null ? null : String(selectedAppUserId),
          onPick: (row) => onSelect(row.appUserId),
        }}
        empty={emptySlot}
      />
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
