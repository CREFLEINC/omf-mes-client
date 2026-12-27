import { Checkbox, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { useApiClient } from './api-context';
import { type LookupEntry, type LookupSource, selectableLookupOptions } from './lookup-display';
import { type MasterDataPlant, plantSelectOf } from './master-data-plant';
import { runRequest } from './request';
import { Select } from './select';
import { localName } from './master-name';

export interface WarehouseFilters {
  q: string;
  plantId: string;
  warehouseTypeCode: string;
  includeInactive: boolean;
}

export const defaultWarehouseFilters: WarehouseFilters = {
  q: '',
  plantId: '',
  warehouseTypeCode: '',
  includeInactive: false,
};

const plantIdQuery = (value: string): { plantId: number } | Record<string, never> => {
  if (value === '') return {};
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? { plantId: parsed } : {};
};

export const warehouseListQuery = (filters: WarehouseFilters) => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...plantIdQuery(filters.plantId),
  ...(filters.warehouseTypeCode === '' ? {} : { warehouseTypeCode: filters.warehouseTypeCode }),
  includeInactive: filters.includeInactive,
});

export const visibleWarehouses = <T extends { isExternal: boolean }>(
  items: readonly T[],
  filters: Pick<WarehouseFilters, 'includeInactive'>,
): T[] => (filters.includeInactive ? [...items] : items.filter((item) => !item.isExternal));

const EMPTY_ENTRIES: LookupEntry[] = [];

const WAREHOUSE_TYPE_GROUP = 'WAREHOUSE_TYPE';

export const useWarehouseFilterOptions = (
  applied: WarehouseFilters,
): {
  plantOptions: { value: string; label: string }[];
  warehouseTypeOptions: { value: string; label: string }[];
} => {
  const { client } = useApiClient();
  const plants = useQuery({
    queryKey: ['warehouse-filter', 'plants'],
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/plants', { params: { query: { includeInactive: true } }, signal }),
      ),
  });
  const types = useQuery({
    queryKey: ['warehouse-filter', 'warehouse-types'],
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode: WAREHOUSE_TYPE_GROUP,
              includeInactive: true,
              page: 1,
              size: 200,
            },
          },
          signal,
        }),
      ),
  });

  const plantSource: LookupSource<LookupEntry> = {
    entries:
      plants.data?.items.map((item) => ({
        value: String(item.plantId),
        label: item.plantName,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    isError: plants.isError,
    isLoading: plants.isPending,
  };
  const typeSource: LookupSource<LookupEntry> = {
    entries:
      types.data?.items.map((item) => ({
        value: item.code,
        label: item.codeName.trim() === '' ? item.code : localName(item.codeName, item.nameVi),
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    isError: types.isError,
    isLoading: types.isPending,
  };

  return {
    plantOptions: selectableLookupOptions(plantSource, applied.plantId),
    warehouseTypeOptions: selectableLookupOptions(typeSource, applied.warehouseTypeCode),
  };
};

export interface WarehouseFilterBarProps {
  appliedFilters: WarehouseFilters;
  onApplyFilters: (next: WarehouseFilters) => void;
  warehouseTypeOptions: { value: string; label: string }[];
  plantOptions: { value: string; label: string }[];
  plant?: MasterDataPlant;
  showSearch?: boolean;
  afterType?: ReactNode;
  extra?: ReactNode;
  note?: ReactNode;
}

const t = messages.warehouseLocation;

export const WAREHOUSE_SEARCH_DELAY_MS = 300;

export const WarehouseFilterBar = ({
  appliedFilters,
  onApplyFilters,
  warehouseTypeOptions,
  plantOptions,
  plant,
  showSearch = true,
  afterType,
  extra,
  note,
}: WarehouseFilterBarProps) => {
  const [draftQ, setDraftQ] = useState(appliedFilters.q);
  const appliedQ = appliedFilters.q;
  const plantSelect = plantSelectOf(plant, appliedFilters.plantId, [
    { value: '', label: t.filters.plantAll },
    ...plantOptions,
  ]);
  const sentQ = useRef(appliedQ);
  const latest = useRef({ appliedFilters, onApplyFilters });
  latest.current = { appliedFilters, onApplyFilters };

  useEffect(() => {
    if (appliedQ === sentQ.current) return;
    sentQ.current = appliedQ;
    setDraftQ(appliedQ);
  }, [appliedQ]);

  const applyQ = (value: string) => {
    sentQ.current = value;
    latest.current.onApplyFilters({ ...latest.current.appliedFilters, q: value });
  };

  useEffect(() => {
    if (draftQ === sentQ.current) return undefined;
    const timer = window.setTimeout(() => applyQ(draftQ), WAREHOUSE_SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [draftQ]);

  return (
    <div className="warehouse-location-filter filter-field-surface">
      <div className="warehouse-location-filter-row is-one-line">
        {showSearch && (
          <SearchInput
            aria-label={t.filters.searchLabel}
            placeholder={t.filters.searchPlaceholder}
            value={draftQ}
            onChange={(event) => setDraftQ(event.target.value)}
            onSearch={(value) => applyQ(value)}
            onClear={() => {
              setDraftQ('');
              applyQ('');
            }}
            clearLabel={messages.common.clear}
          />
        )}
        {plantSelect !== null && (
          <div className="warehouse-filter-select">
            <Select
              aria-label={t.fields.plant}
              options={plantSelect.options}
              value={plantSelect.value}
              onChange={(value) => onApplyFilters({ ...appliedFilters, plantId: value })}
            />
          </div>
        )}
        <div className="warehouse-filter-select">
          <Select
            aria-label={t.fields.warehouseType}
            options={[{ value: '', label: t.filters.typeAll }, ...warehouseTypeOptions]}
            value={appliedFilters.warehouseTypeCode}
            onChange={(value) => onApplyFilters({ ...appliedFilters, warehouseTypeCode: value })}
          />
        </div>
        {afterType}
        <Checkbox
          checked={appliedFilters.includeInactive}
          onChange={(event) =>
            onApplyFilters({ ...appliedFilters, includeInactive: event.target.checked })
          }
        >
          {messages.common.includeInactive}
        </Checkbox>
        {extra}
      </div>
      {note}
    </div>
  );
};
