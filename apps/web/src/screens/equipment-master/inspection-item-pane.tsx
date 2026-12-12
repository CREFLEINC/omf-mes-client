import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import type { StatusWord } from '../../patterns/status-words';
import { UsageChip } from '../../patterns/usage-chip';
import type { CodeOption } from './code-options';
import { SelectField } from './select-field';
import type { EquipmentInspectionItem, InspectionItemFilters } from './types';
import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { PAGE_SIZES, PageNav, type PageNavMeta } from '../../patterns/page-nav';

const t = messages.equipmentMaster.inspectionItem;

export const REQUIRED_FLAG_WORDS: Record<'required' | 'optional', StatusWord> = {
  required: 'Y',
  optional: 'N',
};

export interface InspectionItemPaneProps {
  items: EquipmentInspectionItem[];
  isLoading: boolean;
  appliedFilters: InspectionItemFilters;
  onApplyFilters: (next: InspectionItemFilters) => void;
  typeOptions: CodeOption[];
  methodOptions: CodeOption[];
  selectedId: number | null;
  onSelect: (item: EquipmentInspectionItem) => void;
  onUnselect: () => void;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: number) => void;
  loadError: ReactNode;
}

const hasAnyFilter = (filters: InspectionItemFilters): boolean =>
  filters.q !== '' || filters.inspectionTypeCode !== '' || filters.includeInactive;

export const useInspectionItemPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  typeOptions,
  methodOptions,
  selectedId,
  onSelect,
  onUnselect,
  pageMeta,
  onChangePage,
  onChangePageSize,
  loadError,
}: InspectionItemPaneProps): { filter: ReactNode; list: ReactNode } => {
  const [draft, setDraft] = useState<InspectionItemFilters>(appliedFilters);

  const applyDraft = (patch: Partial<InspectionItemFilters> = {}): void => {
    const next = { ...draft, ...patch };

    setDraft(next);
    onApplyFilters(next);
  };

  const labelOf = (options: CodeOption[], code: string): string =>
    options.find((option) => option.value === code)?.label ?? code;

  const columns: Column<EquipmentInspectionItem>[] = [
    {
      key: 'itemCode',
      header: t.fields.itemCode,
      width: '128px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.itemCode}>
          <span className="bom-tree-code">{row.itemCode}</span>
        </CutHint>
      ),
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.itemName}>
          {row.itemName}
        </CutHint>
      ),
    },
    {
      key: 'inspectionTypeCode',
      header: t.fields.inspectionType,
      align: 'center',
      width: '104px',
      render: (row) => labelOf(typeOptions, row.inspectionTypeCode),
    },
    {
      key: 'judgmentMethodCode',
      header: t.fields.judgmentMethod,
      align: 'center',
      width: '104px',
      render: (row) => labelOf(methodOptions, row.judgmentMethodCode),
    },
    {
      key: 'requiredFlag',
      header: t.fields.requiredFlag,
      align: 'center',
      width: '84px',
      render: (row) => REQUIRED_FLAG_WORDS[row.requiredFlag ? 'required' : 'optional'],
    },
    {
      key: 'sequenceNo',
      header: t.fields.sequenceNo,
      align: 'end',
      width: '92px',
      render: (row) => String(row.sequenceNo),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      align: 'center',
      width: '84px',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState size="sm" live title={t.noMatchTitle} description={t.noMatchDescription} />
  ) : (
    <EmptyState size="sm" live title={t.emptyTitle} description={t.emptyDescription} />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={4} />
        </div>
      );
    }

    return (
      <>
        <ListTable
          label={t.paneTitle}
          storageKey="omf-mes:equipment-master:columns:inspection-items"
          minWidth="36rem"
          columns={columns}
          rows={items}
          getRowId={(row) => String(row.equipmentInspectionItemId)}
          pick={{
            columnKey: 'itemCode',
            label: (row) => t.pickLabel(row.itemCode, row.itemName),
            currentId: selectedId === null ? null : String(selectedId),
            onPick: onSelect,
            onUnpick: onUnselect,
          }}
          empty={emptySlot}
        />
        {pageMeta !== null && (
          <PageNav
            meta={pageMeta}
            onChangePage={onChangePage}
            sizes={PAGE_SIZES}
            onChangeSize={onChangePageSize}
          />
        )}
      </>
    );
  };

  const filter = (
    <div className="filter-bar">
      <SearchInput
        label={t.searchLabel}
        placeholder={t.searchPlaceholder}
        value={draft.q}
        onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
        onSearch={(value) => applyDraft({ q: value })}
        clearLabel={messages.common.clear}
      />
      <SelectField
        label={t.fields.inspectionType}
        options={[{ value: '', label: t.typeAll }, ...typeOptions]}
        value={draft.inspectionTypeCode}
        onChange={(value) => applyDraft({ inspectionTypeCode: value })}
      />
      <div className="field-cell field-cell-unlabeled">
        <Checkbox
          checked={draft.includeInactive}
          onChange={(event) => applyDraft({ includeInactive: event.target.checked })}
        >
          {messages.common.includeInactive}
        </Checkbox>
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
        </div>
      </div>
    </div>
  );

  return { filter, list: listSlot() };
};
