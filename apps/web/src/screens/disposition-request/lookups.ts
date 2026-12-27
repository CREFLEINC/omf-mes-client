import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchDepartmentList } from '../../patterns/department-list';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import type { LookupEntry, LookupSource } from '../../patterns/lookup-display';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { masterName } from '../../patterns/master-name';
import { fetchUomList } from '../../patterns/uom-list';
import { fetchWarehouseList } from '../../patterns/warehouse-list';
import { SEVERITY_CODE_GROUP, type CodeOption } from './codes';
import type { PageMeta } from './types';

const ROOT = 'disposition-request-lookups';

export interface RequestLookup extends LookupSource {
  entries: LookupEntry[];
  truncated: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const toLookup = (
  data: { entries: LookupEntry[]; page: PageMeta } | undefined,
  isError: boolean,
  isLoading: boolean,
): RequestLookup => ({
  entries: data?.entries ?? EMPTY_ENTRIES,
  truncated: data !== undefined && data.page.total > data.entries.length,
  isError,
  isLoading,
});

const nameOr = (value: string): string =>
  value.trim() === '' ? messages.common.reference.unknown : value;

export const useUomLookup = (): RequestLookup => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [ROOT, 'uoms'],
    queryFn: async (context) => {
      const data = await fetchUomList(context, client);

      return {
        entries: data.items.map((uom) => ({
          value: String(uom.uomId),
          label: nameOr(uom.uomCode),
          isActive: uom.isActive,
        })),
        page: data.page,
      };
    },
  });

  return toLookup(query.data, query.isError, query.isPending);
};

export interface CodeOptionSource {
  options: CodeOption[];
  isLoading: boolean;
  isError: boolean;
}

const toOptions = (
  data: CodeOption[] | undefined,
  isError: boolean,
  isLoading: boolean,
): CodeOptionSource => ({ options: data ?? [], isError, isLoading });

export const useSeverityOptions = (): CodeOptionSource => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [ROOT, 'code-values', SEVERITY_CODE_GROUP],
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, {
        codeGroupCode: SEVERITY_CODE_GROUP,
      });

      return data.items
        .filter((item) => item.isActive)
        .map((item) => ({ value: item.code, label: nameOr(masterName(item, item.codeName)) }));
    },
  });

  return toOptions(query.data, query.isError, query.isPending);
};

export const useDefectWarehouseOptions = (): CodeOptionSource => {
  const { client } = useApiClient();
  const inCurrentPlant = useCurrentPlantFilter();
  const query = useQuery({
    queryKey: [ROOT, 'defect-warehouses'],
    queryFn: async (context) => {
      const data = await fetchWarehouseList(context, client, { isDefect: true });

      return data.items.map((warehouse) => ({
        value: String(warehouse.warehouseId),
        label: `${warehouse.warehouseCode} · ${nameOr(warehouse.warehouseName)}`,
        plantId: warehouse.plantId,
      }));
    },
  });

  return toOptions(
    query.data
      ?.filter((option) => inCurrentPlant(option.plantId))
      .map(({ value, label }) => ({ value, label })),
    query.isError,
    query.isPending,
  );
};

export const useDepartmentOptions = (): CodeOptionSource => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: [ROOT, 'departments'],
    queryFn: async (context) => {
      const data = await fetchDepartmentList(context, client, { includeInactive: false });

      return data.items
        .filter((department) => department.isActive)
        .map((department) => ({
          value: String(department.departmentId),
          label: nameOr(masterName(department, department.departmentName)),
        }));
    },
  });

  return toOptions(query.data, query.isError, query.isPending);
};
