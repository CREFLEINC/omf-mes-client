import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import { SERVER_STATUS_WORDS, type StatusWords } from '../../patterns/status-words';
import type { SelectOption } from './types';
import { useAllPartners, type AllPartners } from '../../patterns/all-partners';

const t = messages.erpPurchaseOrder;

export interface NameLookup {
  options: SelectOption[];
  nameOf: (id: number | null | undefined) => string;
  codeOf: (id: number | null | undefined) => string;
  plainNameOf: (id: number | null | undefined) => string;
  isLoading: boolean;
}

type CodedOption = SelectOption & { code?: string; name?: string };

const EMPTY_OPTIONS: SelectOption[] = [];

const toLookup = (
  options: CodedOption[] | undefined,
  isLoading: boolean,
  isError: boolean,
): NameLookup => {
  const byId = new Map((options ?? EMPTY_OPTIONS).map((option) => [option.value, option]));
  const pick =
    (part: (option: CodedOption) => string) =>
    (id: number | null | undefined): string => {
      if (isError) return t.values.failedName;
      if (isLoading) return t.values.loadingName;
      if (id === null || id === undefined) return t.values.missing;
      const found = byId.get(String(id));
      return found === undefined ? t.values.unknown : part(found);
    };
  return {
    options: options ?? EMPTY_OPTIONS,
    isLoading,
    nameOf: pick((option) => option.label),
    codeOf: pick((option) => option.code ?? option.label),
    plainNameOf: pick((option) => option.name ?? option.label),
  };
};

export const lookupKeys = {
  plants: ['erp-purchase-order', 'lookup', 'plants'] as const,
  uoms: ['erp-purchase-order', 'lookup', 'uoms'] as const,
  code: (codeGroupCode: string) => ['erp-purchase-order', 'lookup', 'code', codeGroupCode] as const,
  item: (itemId: number) => ['erp-purchase-order', 'lookup', 'item', itemId] as const,
};

const toPartnerNames = (data: AllPartners) =>
  data.items.map((item) => ({
    value: String(item.partnerId),
    label: `${item.partnerCode} · ${item.partnerName}`,
    code: item.partnerCode,
    name: item.partnerName,
  }));

export const useSupplierLookup = (): NameLookup => {
  const query = useAllPartners({ select: toPartnerNames });
  return toLookup(query.data, query.isPending, query.isError);
};

export const usePlantLookup = (): NameLookup => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.plants,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/plants', { params: { query: { includeInactive: true } } }),
      );
      return data.items.map((item) => ({
        value: String(item.plantId),
        label: `${item.plantCode} · ${item.plantName}`,
      }));
    },
  });
  return toLookup(query.data, query.isPending, query.isError);
};

export const useUomLookup = (enabled: boolean): NameLookup => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.uoms,
    enabled,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } }),
      );
      return data.items.map((item) => ({ value: String(item.uomId), label: item.uomCode }));
    },
  });
  return toLookup(query.data, enabled && query.isPending, query.isError);
};

export interface CodeLookup {
  options: SelectOption[];
  nameOf: (code: string | null | undefined) => string;
}

export const useCodeLookup = (codeGroupCode: string, enabled = true): CodeLookup => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.code(codeGroupCode),
    enabled,
    queryFn: async () => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/code-values', {
            params: { query: { codeGroupCode, includeInactive: true, page, size } },
          }),
        ),
      );
      return data.items.map((value) => ({
        value: value.code,
        label: masterName(value, value.codeName),
      }));
    },
  });
  const options = query.data ?? EMPTY_OPTIONS;
  const names = new Map(options.map((option) => [option.value, option.label]));
  return {
    options,
    nameOf: (code) => {
      if (code === null || code === undefined || code.trim() === '') return t.values.missing;
      return names.get(code) ?? code;
    },
  };
};

export const REGISTRATION_STATUS_WORDS = {
  ...SERVER_STATUS_WORDS.LOGISTICS_DOCUMENT_STATUS,
  OPEN: 'Active',
  CLOSED: 'Done',
  CANCELLED: 'Canceled',
} as const satisfies StatusWords;

export const useStatusLookup = (): CodeLookup => {
  const lookup = useCodeLookup('LOGISTICS_DOCUMENT_STATUS');
  const labelOf = (code: string, name: string): string =>
    (t.registrationStatus as Record<string, string | undefined>)[code] ?? name;
  return {
    options: lookup.options.map((option) => ({
      ...option,
      label: labelOf(option.value, option.label),
    })),
    nameOf: (code) =>
      code === null || code === undefined
        ? lookup.nameOf(code)
        : labelOf(code, lookup.nameOf(code)),
  };
};

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);
  return apiError.kind === 'http' && apiError.status === 404;
};

export const useItemNames = (itemIds: readonly number[]): ((itemId: number) => string) => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];
  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: lookupKeys.item(itemId),
      queryFn: () =>
        runRequest(() => client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } })),
    })),
  });
  const labels = new Map(
    uniqueIds.map((itemId, index) => {
      const result = results[index];
      if (result === undefined || result.isPending) return [itemId, t.values.loadingName];
      if (result.data !== undefined) {
        const { itemCode, itemName } = result.data.item;
        return [itemId, `${itemCode} · ${itemName}`];
      }
      return [itemId, isNotFound(result.error) ? t.values.unknown : t.values.failedName];
    }),
  );
  return (itemId) => labels.get(itemId) ?? t.values.unknown;
};
