import {
  AlertBanner,
  Button,
  type Column,
  EmptyState,
  IconButton,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DisabledAction } from './disabled-action';
import { lookupLabel } from './options';
import type { LookupEntry } from './types';
import type { UomConversionDraft } from './uom-conversion-draft';
import { duplicateDraftIds } from './uom-conversion-validation';

const t = messages.itemExtendedAttrs.uomConversion;
const shared = messages.itemExtendedAttrs;

export interface UomConversionPaneProps {
  drafts: UomConversionDraft[];
  isLoading: boolean;
  uomEntries: LookupEntry[];
  isUomLoading: boolean;
  isUomError?: boolean;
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
}

const orEmptyMark = (value: string): string => (value === '' ? shared.values.empty : value);

const toLookupId = (value: string): number | null => (value === '' ? null : Number(value));

export const UomConversionPane = ({
  drafts,
  isLoading,
  uomEntries,
  isUomLoading,
  isUomError,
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
}: UomConversionPaneProps) => {
  const duplicates = duplicateDraftIds(drafts);

  const uomLabel = (value: string): string =>
    lookupLabel(uomEntries, toLookupId(value), isUomLoading, isUomError);

  const periodLabel = (draft: UomConversionDraft): string =>
    t.values.period(orEmptyMark(draft.effectiveFrom), orEmptyMark(draft.effectiveTo));

  const rowName = (draft: UomConversionDraft): string =>
    `${uomLabel(draft.fromUomId)} → ${uomLabel(draft.toUomId)} ${orEmptyMark(draft.effectiveFrom)}`;

  const columns: Column<UomConversionDraft>[] = [
    {
      key: 'fromUomId',
      header: t.fields.fromUom,
      width: '120px',
      align: 'center',
      render: (row) => uomLabel(row.fromUomId),
    },
    {
      key: 'toUomId',
      header: t.fields.toUom,
      width: '120px',
      align: 'center',
      render: (row) => uomLabel(row.toUomId),
    },
    {
      key: 'conversionRate',
      header: t.fields.conversionRate,
      width: '120px',
      align: 'center',
      render: (row) => orEmptyMark(row.conversionRate),
    },
    {
      key: 'validPeriod',
      header: t.fields.validPeriod,
      align: 'center',
      width: '200px',
      render: (row) => periodLabel(row),
    },
    {
      key: 'edit',
      header: t.fields.edit,
      align: 'center',
      width: '96px',
      render: (row) => (
        <>
          <IconButton
            icon="edit"
            size="sm"
            aria-label={t.actions.editRow(rowName(row))}
            onClick={() => onEdit(row.draftId)}
          />
          <IconButton
            icon="delete"
            size="sm"
            aria-label={t.actions.removeRow(rowName(row))}
            onClick={() => onRemove(row.draftId)}
          />
        </>
      ),
    },
  ];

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
      <div className="wide-table">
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
      {optionsNotice}

      {duplicates.size > 0 && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.validation.duplicateInList}</AlertBanner>
        </div>
      )}

      <div className="filter-bar">
        <div className="field-cell">
          <Button variant="outlined" onClick={onAdd}>
            {t.actions.add}
          </Button>
        </div>
      </div>

      {listSlot()}

      <div className="form-actions">
        <Button variant="outlined" disabled={!isDirty} onClick={onCancel}>
          {messages.common.cancel}
        </Button>

        {duplicates.size > 0 ? (
          <DisabledAction
            label={messages.common.save}
            reason={t.actionReasons.saveBlockedByDuplicate}
          />
        ) : (
          <Button disabled={!isDirty || isSaving} loading={isSaving} onClick={onSave}>
            {messages.common.save}
          </Button>
        )}
      </div>
    </section>
  );
};
