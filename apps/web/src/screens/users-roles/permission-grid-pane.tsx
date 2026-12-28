import { Button, Checkbox, Icon, SkeletonText, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useState } from 'react';

import { ListEmpty } from '../../patterns/list-empty';
import { DisabledAction } from './disabled-action';
import { toPermissionRows, type PermissionGroup, type PermissionRow } from './permission-catalog';

const t = messages.usersRoles;

export interface PermissionGridPaneProps {
  roleLabel: string;
  groups: PermissionGroup[];
  isLoading: boolean;
  loadError: ReactNode;
  banner: ReactNode;
  unlistedNotice: ReactNode;
  isDirty: boolean;
  isSaving: boolean;
  onToggle: (code: string) => void;
  onSetGroup: (codes: readonly string[], grant: boolean) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onSave: () => void;
  onCancel: () => void;
  showActions?: boolean;
}

export const PermissionGridPane = ({
  roleLabel,
  groups,
  isLoading,
  loadError,
  banner,
  unlistedNotice,
  isDirty,
  isSaving,
  onToggle,
  onSetGroup,
  onSelectAll,
  onClearAll,
  onSave,
  onCancel,
  showActions = true,
}: PermissionGridPaneProps) => {
  const rows = toPermissionRows(groups);

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const toggleGroup = (key: string): void => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);

      return next;
    });
  };

  const columns: Column<PermissionRow>[] = [
    {
      key: 'granted',
      header: t.permission.columns.granted,
      width: '5rem',
      align: 'center',
      render: (row) => (
        <Checkbox
          checked={row.isGranted}
          disabled={isSaving}
          aria-label={`${roleLabel} · ${row.label} · ${
            row.isGranted ? t.permission.granted : t.permission.notGranted
          }`}
          onChange={() => {
            onToggle(row.code);
          }}
        />
      ),
    },
    {
      key: 'label',
      header: t.permission.columns.name,
      render: (row) => row.label,
    },
    {
      key: 'code',
      header: <span className="visually-hidden">{t.permission.columns.code}</span>,
      width: '9rem',
      align: 'center',
      render: (row) => t.permission.platforms[row.code.split('-')[0] ?? ''] ?? row.code,
    },
  ];

  const tableSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.permissions}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div className="permission-table-scroll">
        <Table<PermissionRow>
          caption={t.permission.tableCaption(roleLabel)}
          density="compact"
          columns={columns}
          rows={rows}
          getRowId={(row) => row.code}
          empty={
            <ListEmpty
              live
              title={t.permission.empty.none}
              description={t.permission.empty.noneDescription}
            />
          }
          groupBy={(row) => row.groupKey}
          renderGroupHeader={(groupKey, groupRows) => {
            const isOpen = expanded.has(groupKey);
            const granted = groupRows.filter((row) => row.isGranted).length;
            const groupLabel = groupRows[0]?.groupLabel ?? groupKey;

            return (
              <div className="permission-group-head">
                <span className="permission-group-check">
                  <Checkbox
                    checked={granted > 0 && granted === groupRows.length}
                    indeterminate={granted > 0 && granted < groupRows.length}
                    disabled={isSaving}
                    aria-label={`${roleLabel} · ${groupLabel} · ${t.permission.groupSelectAll}`}
                    onChange={() => {
                      onSetGroup(
                        groupRows.map((row) => row.code),
                        granted < groupRows.length,
                      );
                    }}
                  />
                </span>
                <button
                  type="button"
                  className="permission-group-toggle"
                  aria-expanded={isOpen}
                  onClick={() => {
                    toggleGroup(groupKey);
                  }}
                >
                  <Icon name={isOpen ? 'expand_more' : 'chevron_right'} size={18} aria-hidden />
                  <span className="permission-group-name">{groupLabel}</span>
                  <span
                    className="permission-group-count"
                    aria-label={t.permission.groupCountLabel(granted, groupRows.length)}
                  >
                    {t.permission.groupCount(granted, groupRows.length)}
                  </span>
                </button>
              </div>
            );
          }}
        />
      </div>
    );
  };

  const hasRows = rows.length > 0 && (loadError === null || loadError === undefined) && !isLoading;

  return (
    <section
      className="pane users-roles-pane users-roles-permission-pane"
      aria-label={t.panes.permission}
    >
      <div className="pane-heading-row users-roles-heading">
        <h3 className="pane-title">{t.panes.permission}</h3>
        {hasRows && (
          <div className="permission-bulk-actions">
            <Button
              variant="outlined"
              size="sm"
              className="app-button-neutral"
              disabled={isSaving}
              onClick={onSelectAll}
            >
              {t.permission.selectAll}
            </Button>
            <Button
              variant="outlined"
              size="sm"
              className="app-button-neutral"
              disabled={isSaving}
              onClick={onClearAll}
            >
              {t.permission.clearAll}
            </Button>
          </div>
        )}
      </div>
      {banner}
      {unlistedNotice}

      {tableSlot()}

      {showActions && (
        <div className="form-actions">
          <Button variant="outlined" disabled={!isDirty || isSaving} onClick={onCancel}>
            {messages.common.cancel}
          </Button>

          {isDirty || isSaving ? (
            <Button disabled={isSaving} loading={isSaving} onClick={onSave}>
              {messages.common.save}
            </Button>
          ) : (
            <DisabledAction
              variant="filled"
              label={messages.common.save}
              reason={t.actionReasons.saveNoChanges}
            />
          )}
        </div>
      )}
    </section>
  );
};
