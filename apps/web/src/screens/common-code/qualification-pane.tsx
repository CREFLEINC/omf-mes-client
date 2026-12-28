import {
  AlertBanner,
  Button,
  type Column,
  EmptyState,
  Icon,
  IconButton,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import type { QualificationDraft } from './qualification-draft';
import { duplicateDraftIds } from './qualification-validation';
import type { LookupEntry } from './types';

const t = messages.commonCode.qualification;

export interface QualificationPaneProps {
  drafts: QualificationDraft[];
  isLoading: boolean;
  processes: LookupSource<LookupEntry>;
  certifiers: LookupSource<LookupEntry>;
  loadError: ReactNode;
  banner: ReactNode;
  isDirty: boolean;
  isLocked: boolean;
  isSaving: boolean;
  onAdd: () => void;
  onEdit: (draftId: string) => void;
  onRemove: (draftId: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

const orEmptyMark = (value: string): string =>
  value === '' ? messages.commonCode.values.empty : value;

export const QualificationPane = ({
  drafts,
  isLoading,
  processes,
  certifiers,
  loadError,
  banner,
  isDirty,
  isLocked,
  isSaving,
  onAdd,
  onEdit,
  onRemove,
  onSave,
  onCancel,
}: QualificationPaneProps) => {
  const duplicates = duplicateDraftIds(drafts);

  const processLabel = (processId: string): string => {
    if (processId === '') return t.values.allProcesses;

    return lookupDisplayLabel(processes, processId);
  };

  const periodLabel = (draft: QualificationDraft): string => {
    if (draft.validFrom === '' && draft.validTo === '') return messages.commonCode.values.empty;

    return t.values.period(orEmptyMark(draft.validFrom), orEmptyMark(draft.validTo));
  };

  const columns: Column<QualificationDraft>[] = [
    {
      key: 'processId',
      header: t.fields.process,
      align: 'center',
      render: (row) => processLabel(row.processId),
    },
    {
      key: 'certificateNo',
      header: t.fields.certificateNo,
      align: 'center',
      render: (row) => orEmptyMark(row.certificateNo),
    },
    {
      key: 'validPeriod',
      header: t.fields.validPeriod,
      align: 'center',
      render: (row) => periodLabel(row),
    },
    {
      key: 'certifiedBy',
      header: t.fields.certifiedBy,
      align: 'center',
      render: (row) => lookupDisplayLabel(certifiers, row.certifiedBy),
    },
    {
      key: 'edit',
      header: t.fields.manage,
      align: 'center',
      width: '96px',
      render: (row) => (
        <span className="users-roles-row-actions">
          <IconButton
            icon="edit"
            size="sm"
            disabled={isLocked}
            aria-label={t.actions.editRow(processLabel(row.processId))}
            onClick={() => onEdit(row.draftId)}
          />
          <IconButton
            icon="delete"
            size="sm"
            disabled={isLocked}
            aria-label={t.actions.removeRow(processLabel(row.processId))}
            onClick={() => onRemove(row.draftId)}
          />
        </span>
      ),
    },
  ];

  const saveAction = (): ReactNode => {
    if (isSaving) {
      return (
        <Button disabled loading>
          {messages.common.save}
        </Button>
      );
    }

    return (
      <Button disabled={isLocked || duplicates.size > 0 || !isDirty} onClick={onSave}>
        {messages.common.save}
      </Button>
    );
  };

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
      <div className="wide-table common-code-qualification-table">
        <Table
          density="compact"
          columns={columns}
          rows={drafts}
          getRowId={(row) => row.draftId}
          empty={
            <EmptyState
              size="sm"
              live
              title={t.empty.noneTitle}
              description={t.empty.noneDescription}
            />
          }
        />
      </div>
    );
  };

  return (
    <section className="pane" aria-label={t.paneTitle}>
      {banner}

      {duplicates.size > 0 && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.validation.duplicatePair}</AlertBanner>
        </div>
      )}

      <div className="section-heading-row common-code-qualification-add-row">
        <h3 className="subsection-title">{t.paneTitle}</h3>
        <Button leadingIcon={<Icon name="add" size={18} />} disabled={isLocked} onClick={onAdd}>
          {t.actions.add}
        </Button>
      </div>

      {listSlot()}

      <div className="form-actions">
        <Button variant="outlined" disabled={!isDirty || isLocked} onClick={onCancel}>
          {messages.common.cancel}
        </Button>

        {saveAction()}
      </div>
    </section>
  );
};
