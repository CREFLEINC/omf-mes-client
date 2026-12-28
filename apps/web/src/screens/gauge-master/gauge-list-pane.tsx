import {
  AlertBanner,
  Button,
  type Column,
  EmptyState,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { type MasterDataPlant, plantSelectOf } from '../../patterns/master-data-plant';
import { CalibrationBadge } from './calibration-badge';
import { judgeCalibration } from './calibration-status';
import { type CodeOption, codeLabel, defaultGaugeFilters } from './code-options';
import { SelectField } from './select-field';
import { StateChip, gaugeStateOf } from './status-chip';
import type { Equipment, GaugeFilters, GaugeStatusFilter } from './types';

export interface GaugeListPaneProps {
  items: Equipment[];
  isLoading: boolean;
  appliedFilters: GaugeFilters;
  onApplyFilters: (next: GaugeFilters) => void;
  plantOptions: CodeOption[];
  plant: MasterDataPlant;
  today: string;
  typeOptions: CodeOption[];
  typeOptionsNote?: string;
  isTruncated: boolean;
  selectedId: number | null;
  onSelect: (equipmentId: number | null) => void;
  loadError: ReactNode;
}

const t = messages.gaugeMaster;

interface DraftFilters {
  q: string;
  plantId: string;
  equipmentTypeCode: string;
}

const draftOf = (filters: GaugeFilters): DraftFilters => ({
  q: filters.q,
  plantId: filters.plantId,
  equipmentTypeCode: filters.equipmentTypeCode,
});

const STATUS_OPTIONS: readonly { value: GaugeStatusFilter; label: string }[] = [
  { value: 'active', label: t.state.active },
  { value: 'inactive', label: t.state.inactive },
  { value: 'disposed', label: t.state.disposed },
  { value: 'all', label: t.filters.statusAll },
];

const CALIBRATION_OPTIONS: readonly CodeOption[] = [
  { value: 'all', label: t.filters.calibrationAll },
  { value: 'overdue', label: t.filters.calibrationOverdue },
];

const hasAnyFilter = (filters: GaugeFilters): boolean =>
  filters.q !== '' ||
  filters.plantId !== '' ||
  filters.equipmentTypeCode !== '' ||
  filters.overdueOnly ||
  filters.status !== 'active';

const isOverdue = (gauge: Equipment, today: string): boolean => {
  const { status } = judgeCalibration(gauge, today);

  return status === 'never' || status === 'expired';
};

export const useGaugeListPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  plantOptions,
  plant,
  today,
  typeOptions,
  typeOptionsNote,
  isTruncated,
  selectedId,
  onSelect,
  loadError,
}: GaugeListPaneProps): {
  filter: ReactNode;
  list: ReactNode;
  visibleCount: number | undefined;
} => {
  const [draft, setDraft] = useState<DraftFilters>(draftOf(appliedFilters));
  const { q: appliedQ, plantId: appliedPlantId, equipmentTypeCode: appliedType } = appliedFilters;

  useEffect(() => {
    setDraft({ q: appliedQ, plantId: appliedPlantId, equipmentTypeCode: appliedType });
  }, [appliedQ, appliedPlantId, appliedType]);

  const applyDraft = (overrides: Partial<DraftFilters> = {}): void => {
    onApplyFilters({ ...appliedFilters, ...draft, ...overrides });
  };

  const resetAll = (): void => {
    setDraft(draftOf(defaultGaugeFilters));
    onApplyFilters(defaultGaugeFilters);
  };

  const isChanged = hasChangedFilters(
    defaultGaugeFilters,
    { ...appliedFilters, ...draft },
    appliedFilters,
  );

  const plantSelect = plantSelectOf(plant, draft.plantId, [
    { value: '', label: t.filters.plantAll },
    ...plantOptions,
  ]);

  const visible = items.filter(
    (gauge) =>
      (!appliedFilters.overdueOnly || isOverdue(gauge, today)) &&
      (appliedFilters.status !== 'inactive' || gaugeStateOf(gauge) === 'inactive'),
  );

  const columns: Column<Equipment>[] = [
    {
      key: 'equipmentCode',
      header: t.fields.gaugeCode,
      width: '100px',
      align: 'center',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.equipmentCode}>
          {row.equipmentCode}
        </CutHint>
      ),
    },
    {
      key: 'equipmentName',
      header: t.fields.gaugeName,
      width: '180px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.equipmentName}>
          {row.equipmentName}
        </CutHint>
      ),
    },
    {
      key: 'equipmentTypeCode',
      header: t.fields.gaugeType,
      width: '100px',
      align: 'center',
      render: (row) => codeLabel(row.equipmentTypeCode, typeOptions),
    },
    {
      key: 'calibration',
      header: t.fields.calibration,
      width: '130px',
      align: 'center',
      render: (row) => <CalibrationBadge judgment={judgeCalibration(row, today)} />,
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      width: '90px',
      align: 'center',
      render: (row) => <StateChip gauge={row} />,
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.noMatchTitle}
      description={t.empty.noMatchDescription}
      action={
        <Button variant="outlined" onClick={resetAll}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState size="sm" live title={t.empty.noneTitle} description={t.empty.noneDescription} />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.gauges}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <ListTable
        label={t.paneTitle}
        storageKey="omf-mes:gauge-master:columns:v3"
        fitContent
        columns={columns}
        rows={visible}
        getRowId={(row) => String(row.equipmentId)}
        pick={{
          label: (row) => row.equipmentCode,
          currentId: selectedId === null ? null : String(selectedId),
          onPick: (row) => onSelect(row.equipmentId),
          onUnpick: () => onSelect(null),
        }}
        empty={emptySlot}
      />
    );
  };

  const filter = (
    <div className="filter-bar gauge-master-filter">
      {plantSelect !== null && (
        <SelectField
          label={t.fields.plant}
          options={plantSelect.options}
          value={plantSelect.value}
          onChange={(value) => setDraft((prev) => ({ ...prev, plantId: value }))}
        />
      )}
      <SelectField
        label={t.fields.gaugeType}
        options={[{ value: '', label: t.filters.typeAll }, ...typeOptions]}
        value={draft.equipmentTypeCode}
        onChange={(value) => setDraft((prev) => ({ ...prev, equipmentTypeCode: value }))}
        note={typeOptionsNote}
      />
      <SearchInput
        containerClassName="gauge-master-search"
        label={t.filters.searchLabel}
        placeholder={t.filters.searchPlaceholder}
        value={draft.q}
        onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
        onSearch={(value) => applyDraft({ q: value })}
        clearLabel={messages.common.clear}
      />
      <SelectField
        label={t.filters.statusLabel}
        options={STATUS_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
        value={appliedFilters.status}
        onChange={(value) =>
          onApplyFilters({ ...appliedFilters, status: value as GaugeStatusFilter })
        }
      />
      <SelectField
        label={t.filters.calibrationLabel}
        options={[...CALIBRATION_OPTIONS]}
        value={appliedFilters.overdueOnly ? 'overdue' : 'all'}
        onChange={(value) =>
          onApplyFilters({ ...appliedFilters, overdueOnly: value === 'overdue' })
        }
      />
      <div className="field-cell field-cell-unlabeled gauge-master-filter-actions">
        <div className="filter-actions">
          <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={resetAll}>
              {messages.common.reset}
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  const list = (
    <>
      {appliedFilters.overdueOnly && isTruncated && (
        <AlertBanner variant="warning">{t.overdueOnLoadedOnly}</AlertBanner>
      )}
      {appliedFilters.status === 'inactive' && isTruncated && (
        <AlertBanner variant="warning">{t.inactiveOnLoadedOnly}</AlertBanner>
      )}

      {listSlot()}
    </>
  );

  const isScreenFiltered = appliedFilters.overdueOnly || appliedFilters.status === 'inactive';

  return {
    filter,
    list,
    visibleCount: isScreenFiltered && !isLoading ? visible.length : undefined,
  };
};
