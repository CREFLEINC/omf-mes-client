import { Button, Checkbox } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { useMasterDataPlant } from '../../patterns/master-data-plant';
import { Select } from '../../patterns/select';
import { DEFAULT_PLAN_FILTERS, INSPECTION_TYPE_OPTIONS } from './code-options';
import { FieldLabel } from './field-label';
import { clearFilter, toFilterChips } from './filters';
import { useItemNameLabels } from './queries';
import type { PlanFilters } from './types';
import { usageOf, withUsage, type PlanUsage } from './usage';

const t = messages.inspectionStandard;

const ALL = [{ value: '', label: t.filters.all }];

const FOLDED_KEYS: readonly (keyof PlanFilters)[] = ['q', 'versionStatus', 'hasXrf'];

export interface PlanFilterBarProps {
  appliedFilters: PlanFilters;
  onApplyFilters: (next: PlanFilters) => void;
  actions?: ReactNode;
  sheetTypeCode?: string | null;
}

export const PlanFilterBar = ({
  appliedFilters,
  onApplyFilters,
  actions,
  sheetTypeCode = null,
}: PlanFilterBarProps) => {
  const more = useFilterMore();
  const typeSelectId = useId();
  const statusSelectId = useId();
  const itemSelectId = useId();
  const usageSelectId = useId();
  const plant = useMasterDataPlant();

  const [draft, setDraft] = useState<PlanFilters>(appliedFilters);
  const applyNow = (patch: Partial<PlanFilters>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onApplyFilters(next);
  };
  const {
    hasXrf: appliedHasXrf,
    q: appliedQ,
    inspectionTypeCode: appliedInspectionTypeCode,
    itemId: appliedItemId,
    includeInactive: appliedIncludeInactive,
    inactiveOnly: appliedInactiveOnly,
    versionStatus: appliedVersionStatus,
  } = appliedFilters;

  useEffect(() => {
    setDraft({
      hasXrf: appliedHasXrf ?? false,
      q: appliedQ,
      inspectionTypeCode: appliedInspectionTypeCode,
      itemId: appliedItemId,
      includeInactive: appliedIncludeInactive,
      inactiveOnly: appliedInactiveOnly,
      versionStatus: appliedVersionStatus,
    });
  }, [
    appliedHasXrf,
    appliedQ,
    appliedInspectionTypeCode,
    appliedItemId,
    appliedIncludeInactive,
    appliedInactiveOnly,
    appliedVersionStatus,
  ]);

  const toItemId = (value: string): number | null => (value === '' ? null : Number(value));
  const itemLabelOf = useItemNameLabels([toItemId(draft.itemId)]);
  const draftItemLabel = itemLabelOf(toItemId(draft.itemId)) ?? '';
  const appliedChips = toFilterChips(appliedFilters);
  const hiddenChips = FOLDED_KEYS.flatMap((key) => appliedChips.filter((chip) => chip.key === key));
  const isChanged = hasChangedFilters(DEFAULT_PLAN_FILTERS, draft, appliedFilters);

  return (
    <>
      <div className="filter-bar">
        <div className="field-cell inspection-standard-type-filter">
          <FieldLabel htmlFor={typeSelectId} label={t.filters.inspectionType} />
          <Select
            id={typeSelectId}
            options={[{ value: '', label: t.filters.typeAll }, ...INSPECTION_TYPE_OPTIONS]}
            value={draft.inspectionTypeCode}
            onChange={(value) =>
              value === sheetTypeCode
                ? onApplyFilters({ ...DEFAULT_PLAN_FILTERS, inspectionTypeCode: value })
                : applyNow({ inspectionTypeCode: value })
            }
          />
        </div>

        <div className="field-cell search-select-cell inspection-standard-item-filter">
          <FieldLabel htmlFor={itemSelectId} label={t.filters.item} />
          <ItemSelect
            id={itemSelectId}
            includeInactive
            plantId={plant.plantId}
            selectedOption={
              draft.itemId === '' || draftItemLabel === ''
                ? null
                : { value: draft.itemId, label: draftItemLabel }
            }
            leadingOptions={ALL}
            value={draft.itemId}
            placeholder={t.filters.all}
            onChange={(value) => applyNow({ itemId: value })}
          />
        </div>

        <div className="field-cell">
          <FieldLabel htmlFor={usageSelectId} label={t.filters.usageSelect} />
          <Select
            id={usageSelectId}
            options={[
              { value: 'all', label: t.filters.all },
              { value: 'active', label: t.filters.usageActive },
              { value: 'inactive', label: t.filters.usageInactive },
            ]}
            value={usageOf(draft)}
            onChange={(value) => {
              const next = withUsage(draft, value as PlanUsage);
              applyNow({ includeInactive: next.includeInactive, inactiveOnly: next.inactiveOnly });
            }}
          />
        </div>

        <div className="filter-actions field-cell-unlabeled">
          <Button type="button" variant="filled" onClick={() => onApplyFilters(draft)}>
            {messages.common.search}
          </Button>
          {isChanged && (
            <Button
              variant="outlined"
              onClick={() => {
                setDraft(DEFAULT_PLAN_FILTERS);
                onApplyFilters(DEFAULT_PLAN_FILTERS);
              }}
            >
              {messages.common.reset}
            </Button>
          )}
          <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          {actions !== undefined && (
            <>
              <span className="inspection-standard-filter-divider" aria-hidden />
              {actions}
            </>
          )}
        </div>
      </div>

      <div id={more.id} className="inspection-standard-filter-more" hidden={!more.isOpen}>
        <div className="filter-bar">
          <div className="field-cell field-cell-unlabeled">
            <Checkbox checked={draft.hasXrf ?? false} onChange={(event) => applyNow({ hasXrf: event.target.checked })}>
              {t.filters.hasXrf}
            </Checkbox>
          </div>
          <div className="field-cell inspection-standard-status-filter">
            <FieldLabel htmlFor={statusSelectId} label={t.filters.versionStatus} />
            <Select
              id={statusSelectId}
              options={[
                { value: '', label: t.filters.versionStatusAll },
                ...(['draft', 'confirmed', 'obsolete'] as const).map((status) => ({
                  value: status,
                  label: t.filters.versionStatuses[status],
                })),
              ]}
              value={draft.versionStatus}
              onChange={(value) =>
                applyNow({ versionStatus: value as PlanFilters['versionStatus'] })
              }
            />
          </div>
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) => onApplyFilters(clearFilter(appliedFilters, key))}
      />
    </>
  );
};
