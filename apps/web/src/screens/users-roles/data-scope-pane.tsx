import {
  Button,
  type Column,
  EmptyState,
  Icon,
  IconButton,
  SkeletonText,
  Table,
  Tooltip,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { DataScopeDraft } from './data-scope-draft';
import type { LookupEntry } from './types';

const t = messages.usersRoles;

export interface DataScopePaneProps {
  drafts: DataScopeDraft[];
  isLoading: boolean;
  businessUnitEntries: LookupEntry[];
  plantEntries: LookupEntry[];
  optionsNotice: ReactNode;
  loadError: ReactNode;
  banner: ReactNode;
  isDirty: boolean;
  isSaving: boolean;
  onAdd: () => void;
  onEdit: (draftId: string) => void;
  onRemove: (draftId: string) => void;
  onSave: () => void;
  onCancel: () => void;
  showActions?: boolean;
}

const axisLabel = (entries: LookupEntry[], value: string): string => {
  if (value === '') return t.scope.values.all;

  const entry = entries.find((item) => item.value === value);

  if (entry === undefined) return t.values.unknown;

  return entry.isActive ? entry.label : `${entry.label}${t.values.inactiveSuffix}`;
};

export const DataScopePane = ({
  drafts,
  isLoading,
  businessUnitEntries,
  plantEntries,
  optionsNotice,
  loadError,
  banner,
  isDirty,
  isSaving,
  onAdd,
  onEdit,
  onRemove,
  onSave,
  onCancel,
  showActions = true,
}: DataScopePaneProps) => {
  const rowLabel = (draft: DataScopeDraft): string =>
    t.scope.values.pair(
      axisLabel(businessUnitEntries, draft.businessUnitId),
      axisLabel(plantEntries, draft.plantId),
    );

  const columns: Column<DataScopeDraft>[] = [
    {
      key: 'businessUnitId',
      header: t.scope.fields.businessUnit,
      width: '40%',
      align: 'center',
      render: (row) => axisLabel(businessUnitEntries, row.businessUnitId),
    },
    {
      key: 'plantId',
      header: t.scope.fields.plant,
      width: '40%',
      align: 'center',
      render: (row) => axisLabel(plantEntries, row.plantId),
    },
    {
      key: 'edit',
      align: 'center',
      header: <span className="visually-hidden">{t.scope.fields.edit}</span>,
      width: '20%',
      render: (row) => (
        <span className="users-roles-row-actions">
          <Tooltip content={t.scope.actions.editTooltip}>
            <IconButton
              icon="edit"
              size="sm"
              aria-label={t.scope.actions.editRow(rowLabel(row))}
              onClick={() => {
                onEdit(row.draftId);
              }}
            />
          </Tooltip>
          <Tooltip content={t.scope.actions.removeTooltip}>
            <IconButton
              icon="delete"
              size="sm"
              aria-label={t.scope.actions.removeRow(rowLabel(row))}
              onClick={() => {
                onRemove(row.draftId);
              }}
            />
          </Tooltip>
        </span>
      ),
    },
  ];

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.dataScopes}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div>
        <Table
          density="compact"
          columns={columns}
          rows={drafts}
          getRowId={(row) => row.draftId}
          empty={
            <EmptyState
              size="sm"
              live
              icon={
                <span className="inspection-standard-empty-icon">
                  <Icon name="factory" size={20} />
                </span>
              }
              title={t.scope.empty.none}
              description={t.scope.empty.noneDescription}
            />
          }
        />
      </div>
    );
  };

  return (
    <section className="pane users-roles-pane" aria-label={t.panes.dataScope}>
      <div className="pane-heading-row users-roles-heading">
        <div className="users-roles-scope-title">
          <h3 className="pane-title">{t.panes.dataScope}</h3>
          <p className="iqc-inspection-action-note users-roles-scope-hint" data-tone="info">
            <Icon name="info" size={14} aria-hidden />
            {t.scope.hint}
          </p>
        </div>
        <Button
          variant="outlined"
          size="sm"
          leadingIcon={<Icon name="add" size={18} />}
          onClick={onAdd}
        >
          {t.scope.actions.add}
        </Button>
      </div>
      {banner}
      {optionsNotice}

      {listSlot()}

      {showActions && (
        <div className="form-actions">
          <Button variant="outlined" disabled={!isDirty} onClick={onCancel}>
            {messages.common.cancel}
          </Button>

          <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
            {t.actions.saveScopes}
          </Button>
        </div>
      )}
    </section>
  );
};
