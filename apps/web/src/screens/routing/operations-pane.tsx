import {
  Button,
  Chip,
  type Column,
  EmptyState,
  Icon,
  IconButton,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { DisabledAction } from './disabled-action';
import { SHOWN_OPERATION_FLAG_KEYS } from './operation-order';
import type { OperationDraft } from './types';

const t = messages.routing;

export interface OperationsPaneProps {
  title?: ReactNode;
  drafts: OperationDraft[];
  processLabel: (processId: string) => string;
  isLoading: boolean;
  isRevisionSelected: boolean;
  loadError: ReactNode;
  optionsNotice: ReactNode;
  isEditable: boolean;
  lockReason: string;
  isDirty: boolean;
  isSaving: boolean;
  saveBlockedReason: string | null;
  removeBlockedReason: (draft: OperationDraft) => string | null;
  dependenciesBlockedReason: string | null;
  showSaveActions?: boolean;
  showTools?: boolean;
  banner: ReactNode;
  onAdd: () => void;
  onEdit: (draftId: string) => void;
  onRemove: (draftId: string) => void;
  onReorder: (from: number, to: number) => void;
  onSave: () => void;
  onCancel: () => void;
  onOpenDependencies: () => void;
}

const managedItemsLabel = (draft: OperationDraft): string => {
  const enabled = SHOWN_OPERATION_FLAG_KEYS.filter((key) => draft[key]).map(
    (key) => t.operationFlags[key],
  );

  return enabled.length === 0 ? t.values.none : enabled.join(' · ');
};

const ManagedItemsSummary = ({ draft }: { draft: OperationDraft }) => {
  const [isOpen, setIsOpen] = useState(false);
  const listId = useId();
  const enabled = SHOWN_OPERATION_FLAG_KEYS.filter((key) => draft[key]).map(
    (key) => t.operationFlags[key],
  );
  const [first] = enabled;
  if (first === undefined || enabled.length === 1) return <>{managedItemsLabel(draft)}</>;

  return (
    <div className="routing-managed-accordion">
      <button
        type="button"
        className="routing-managed-toggle"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => setIsOpen((open) => !open)}
      >
        {t.values.moreItems(first, enabled.length - 1)}
        <Icon name={isOpen ? 'expand_less' : 'expand_more'} size={18} aria-hidden="true" />
      </button>
      {isOpen && (
        <ul id={listId} className="routing-managed-list">
          {enabled.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
      )}
    </div>
  );
};

const orEmptyMark = (value: string): string => (value === '' ? t.values.empty : value);

export const OperationsPane = ({
  title,
  drafts,
  processLabel,
  isLoading,
  isRevisionSelected,
  loadError,
  optionsNotice,
  isEditable,
  lockReason,
  isDirty,
  isSaving,
  saveBlockedReason,
  dependenciesBlockedReason,
  removeBlockedReason,
  banner,
  onAdd,
  onEdit,
  onRemove,
  onReorder,
  onSave,
  onCancel,
  onOpenDependencies,
  showSaveActions = true,
  showTools = true,
}: OperationsPaneProps) => {
  const lockNoteId = useId();
  const columns: Column<OperationDraft>[] = [
    {
      key: 'displayNo',
      header: t.fields.operationNo,
      align: 'center',
      width: '64px',
      render: (_row, rowIndex) => String(rowIndex + 1),
    },
    {
      key: 'processId',
      header: t.fields.process,
      align: 'center',
      render: (row) => processLabel(row.processId),
    },
    { key: 'operationName', header: t.fields.operationName, align: 'center' },
    {
      key: 'managedItems',
      header: t.fields.managedItems,
      render: (row) =>
        row.materialInputManaged ? (
          <ManagedItemsSummary draft={row} />
        ) : (
          <span className="routing-managed-with-chip">
            <ManagedItemsSummary draft={row} />
            <Chip variant="status" size="sm" status="idle">
              {t.values.inputScanOff}
            </Chip>
          </span>
        ),
    },
    {
      key: 'standardCycleTimeSec',
      header: t.fields.standardCycleTimeSec,
      align: 'center',
      width: '112px',
      render: (row) => orEmptyMark(row.standardCycleTimeSec),
    },
    {
      key: 'standardYieldRate',
      header: t.fields.standardYieldRate,
      align: 'center',
      width: '120px',
      render: (row) =>
        row.standardYieldRate === '' ? t.values.empty : t.values.percent(row.standardYieldRate),
    },
    {
      key: 'rowActions',
      header: t.fields.rowActions,
      align: 'center',
      width: '96px',
      render: (row, rowIndex) => {
        const removeReason = isEditable ? removeBlockedReason(row) : null;
        const removeNoteId = `${lockNoteId}-${row.draftId}`;

        return (
          <span className="routing-row-actions" title={isEditable ? undefined : lockReason}>
            <IconButton
              icon="edit"
              size="sm"
              aria-label={t.actions.editOperation(rowIndex + 1)}
              aria-describedby={isEditable ? undefined : lockNoteId}
              disabled={!isEditable}
              onClick={() => onEdit(row.draftId)}
            />
            <span title={removeReason ?? undefined}>
              <IconButton
                icon="delete"
                size="sm"
                aria-label={t.actions.removeOperation(rowIndex + 1)}
                aria-describedby={
                  isEditable ? (removeReason === null ? undefined : removeNoteId) : lockNoteId
                }
                disabled={!isEditable || removeReason !== null}
                onClick={() => onRemove(row.draftId)}
              />
            </span>
            {removeReason !== null && (
              <span id={removeNoteId} className="routing-visually-hidden">
                {removeReason}
              </span>
            )}
          </span>
        );
      },
    },
  ];

  const listSlot = (): ReactNode => {
    if (!isRevisionSelected) {
      return <EmptyState size="sm" title={t.empty.revisionNotSelected} />;
    }

    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.operations}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div className="wide-table routing-operations-table">
        {!isEditable && (
          <span id={lockNoteId} className="routing-visually-hidden">
            {lockReason}
          </span>
        )}
        <Table
          density="compact"
          columns={isEditable ? columns : columns.filter((column) => column.key !== 'rowActions')}
          rows={drafts}
          getRowId={(row) => row.draftId}
          reorderable={isEditable}
          onRowReorder={onReorder}
          empty={
            <EmptyState
              size="sm"
              live
              title={t.empty.operationNoneTitle}
              description={t.empty.operationNoneDescription}
            />
          }
        />
      </div>
    );
  };

  const saveReason = isEditable ? saveBlockedReason : lockReason;

  const tools = (
    <>
      {isEditable && (
        <div className="field-cell">
          <Button variant="text" onClick={onAdd}>
            {t.actions.addOperation}
          </Button>
        </div>
      )}

      {dependenciesBlockedReason === null ? (
        <div className="field-cell">
          <Button variant="text" onClick={onOpenDependencies}>
            {t.actions.dependencies}
          </Button>
        </div>
      ) : (
        <DisabledAction
          label={t.actions.dependencies}
          reason={dependenciesBlockedReason}
          badge={t.values.dependenciesBlockedBadge}
          variant="text"
        />
      )}
    </>
  );

  return (
    <section className="pane" aria-label={t.panes.operations}>
      {optionsNotice}
      {banner}

      {title !== undefined && (
        <div className="pane-heading-row routing-operations-heading">
          <h3 className="pane-title">{title}</h3>
          {isRevisionSelected && showTools && (
            <div className="routing-card-section-tools">{tools}</div>
          )}
        </div>
      )}
      {title === undefined && isRevisionSelected && showTools && (
        <div className="filter-bar">{tools}</div>
      )}

      {listSlot()}

      {isRevisionSelected && showSaveActions && (
        <div className="form-actions">
          <Button variant="outlined" disabled={!isEditable || !isDirty} onClick={onCancel}>
            {messages.common.cancel}
          </Button>

          {saveReason === null ? (
            <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
              {messages.common.save}
            </Button>
          ) : (
            <DisabledAction label={messages.common.save} reason={saveReason} />
          )}
        </div>
      )}
    </section>
  );
};
