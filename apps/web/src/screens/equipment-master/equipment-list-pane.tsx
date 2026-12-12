import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import {
  FilterMoreButton,
  HiddenFilterChips,
  type HiddenFilterChip,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';

import { SERVER_STATUS_WORDS, statusWord } from '../../patterns/status-words';
import { UsageChip } from '../../patterns/usage-chip';
import { type CodeOption, defaultEquipmentFilters, statusLabel } from './code-options';
import { SelectField } from './select-field';
import type { Equipment, EquipmentFilters } from './types';
import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { PAGE_SIZES, PageNav, type PageNavMeta } from '../../patterns/page-nav';

export interface EquipmentListPaneProps {
  items: Equipment[];
  isLoading: boolean;
  appliedFilters: EquipmentFilters;
  onApplyFilters: (next: EquipmentFilters) => void;
  statusOptions: CodeOption[];
  onAdd: () => void;
  selectedId: number | null;
  onSelect: (equipment: Equipment) => void;
  onUnselect: () => void;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: number) => void;
  typeOptions: CodeOption[];
  lineOptions: CodeOption[];
  loadError: ReactNode;
}

const t = messages.equipmentMaster;

type HiddenFlag = 'includeInactive' | 'includeDisposed';

const hasAnyFilter = (filters: EquipmentFilters): boolean =>
  filters.q !== '' ||
  filters.equipmentTypeCode !== '' ||
  filters.productionLineId !== '' ||
  filters.includeInactive ||
  filters.includeDisposed;

interface DraftFilters {
  q: string;
  equipmentTypeCode: string;
  productionLineId: string;
}

const draftOf = (filters: EquipmentFilters): DraftFilters => ({
  q: filters.q,
  equipmentTypeCode: filters.equipmentTypeCode,
  productionLineId: filters.productionLineId,
});

export const useEquipmentListPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  statusOptions,
  onAdd,
  selectedId,
  onSelect,
  onUnselect,
  pageMeta,
  onChangePage,
  onChangePageSize,
  typeOptions,
  lineOptions,
  loadError,
}: EquipmentListPaneProps): { filter: ReactNode; list: ReactNode } => {
  const more = useFilterMore();
  const [draft, setDraft] = useState<DraftFilters>(draftOf(appliedFilters));
  const {
    q: appliedQ,
    equipmentTypeCode: appliedType,
    productionLineId: appliedLine,
  } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ, equipmentTypeCode: appliedType, productionLineId: appliedLine });
  }, [appliedQ, appliedType, appliedLine]);

  const applyDraft = (overrides: Partial<DraftFilters> = {}): void => {
    onApplyFilters({ ...appliedFilters, ...draft, ...overrides });
  };

  const resetAll = (): void => {
    setDraft(draftOf(defaultEquipmentFilters));
    onApplyFilters(defaultEquipmentFilters);
  };

  const typeLabelOf = (code: string): string =>
    typeOptions.find((option) => option.value === code)?.label ?? code;

  const lineLabelOf = (lineId: number | null | undefined): string => {
    if (lineId === null || lineId === undefined) return t.equipmentForm.groupNone;
    return lineOptions.find((option) => option.value === String(lineId))?.label ?? '—';
  };

  const hiddenChips: HiddenFilterChip<HiddenFlag>[] = [
    ...(appliedFilters.includeInactive
      ? [
          {
            key: 'includeInactive' as const,
            label: messages.common.includeInactive,
            removeLabel: t.equipmentFilters.chipRemoveIncludeInactive,
          },
        ]
      : []),
    ...(appliedFilters.includeDisposed
      ? [
          {
            key: 'includeDisposed' as const,
            label: t.equipmentFilters.includeDisposed,
            removeLabel: t.equipmentFilters.chipRemoveIncludeDisposed,
          },
        ]
      : []),
  ];

  const isChanged = hasChangedFilters(
    defaultEquipmentFilters,
    { ...appliedFilters, ...draft },
    appliedFilters,
  );

  const columns: Column<Equipment>[] = [
    {
      key: 'equipmentCode',
      header: t.fields.equipmentCode,
      width: '128px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.equipmentCode}>
          <span className="bom-tree-code">{row.equipmentCode}</span>
        </CutHint>
      ),
    },
    {
      key: 'equipmentName',
      header: t.fields.equipmentName,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.equipmentName}>
          {row.equipmentName}
        </CutHint>
      ),
    },
    {
      key: 'equipmentTypeCode',
      header: t.fields.equipmentType,
      align: 'center',
      width: '96px',
      render: (row) => typeLabelOf(row.equipmentTypeCode),
    },
    {
      key: 'productionLineId',
      header: t.fields.line,
      width: '128px',
      render: (row) => {
        const lineName = lineLabelOf(row.productionLineId);
        return (
          <CutHint className="cut-hint-text" text={lineName}>
            {lineName}
          </CutHint>
        );
      },
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      align: 'center',
      width: '80px',
      render: (row) =>
        statusWord(
          SERVER_STATUS_WORDS.EQUIPMENT_STATUS,
          row.statusCode,
          statusLabel(row.statusCode, statusOptions),
        ),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      align: 'center',
      width: '72px',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.equipmentNoMatchTitle}
      description={t.empty.equipmentNoMatchDescription}
      action={
        <Button variant="outlined" onClick={resetAll}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState
      size="sm"
      live
      title={t.empty.equipmentNoneTitle}
      description={t.empty.equipmentNoneDescription}
      action={<Button onClick={onAdd}>{t.actions.addEquipment}</Button>}
    />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.equipments}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <>
        <ListTable
          label={t.panes.equipmentList}
          storageKey="omf-mes:equipment-master:columns:equipments"
          minWidth="32rem"
          columns={columns}
          rows={items}
          getRowId={(row) => String(row.equipmentId)}
          pick={{
            columnKey: 'equipmentCode',
            label: (row) => row.equipmentCode,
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
    <>
      <div className="filter-bar">
        <SearchInput
          label={t.equipmentFilters.searchLabel}
          placeholder={t.equipmentFilters.searchPlaceholder}
          value={draft.q}
          onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
          onSearch={(value) => applyDraft({ q: value })}
          clearLabel={messages.common.clear}
        />
        <SelectField
          label={t.fields.equipmentType}
          options={[{ value: '', label: t.equipmentFilters.typeAll }, ...typeOptions]}
          value={draft.equipmentTypeCode}
          onChange={(value) => setDraft((prev) => ({ ...prev, equipmentTypeCode: value }))}
        />
        <SelectField
          label={t.fields.line}
          options={[{ value: '', label: t.equipmentFilters.lineAll }, ...lineOptions]}
          value={draft.productionLineId}
          onChange={(value) => setDraft((prev) => ({ ...prev, productionLineId: value }))}
        />
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
            {isChanged && (
              <Button variant="outlined" onClick={resetAll}>
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
        </div>
      </div>

      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar equipment-master-filter-more">
          <div className="equipment-master-filter-checks">
            <Checkbox
              checked={appliedFilters.includeInactive}
              onChange={(event) =>
                onApplyFilters({ ...appliedFilters, includeInactive: event.target.checked })
              }
            >
              {messages.common.includeInactive}
            </Checkbox>
            <Checkbox
              checked={appliedFilters.includeDisposed}
              onChange={(event) =>
                onApplyFilters({ ...appliedFilters, includeDisposed: event.target.checked })
              }
            >
              {t.equipmentFilters.includeDisposed}
            </Checkbox>
          </div>
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) => onApplyFilters({ ...appliedFilters, [key]: false })}
      />
    </>
  );

  return { filter, list: listSlot() };
};

export const EquipmentListPane = (props: EquipmentListPaneProps) => {
  const { filter, list } = useEquipmentListPane(props);

  return (
    <section className="pane equipment-master-pane" aria-label={t.panes.equipmentList}>
      {filter}
      {list}
    </section>
  );
};
