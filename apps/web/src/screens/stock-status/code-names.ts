import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { codeValueName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';

const GROUPS = {
  quality: 'LOT_STATUS',
  inventory: 'INVENTORY_STATUS',
  ownership: 'OWNERSHIP_TYPE',
  lotType: 'LOT_TYPE',
} as const;

export type StockCodeKind = keyof typeof GROUPS;

export type StockCodeNames = Record<StockCodeKind, (code: string) => string>;

export const STOCK_CODE_NAMES_KEY = ['stock-status', 'code-names'] as const;

const useCodeValueQueries = () => {
  const { client } = useApiClient();
  const kinds = Object.keys(GROUPS) as StockCodeKind[];
  const results = useQueries({
    queries: kinds.map((kind) => ({
      queryKey: [...STOCK_CODE_NAMES_KEY, GROUPS[kind]] as const,
      queryFn: ({ signal }) =>
        runRequest(() =>
          client.GET('/mdm/code-values', {
            params: { query: { codeGroupCode: GROUPS[kind], includeInactive: true, size: 100 } },
            signal,
          }),
        ),
      staleTime: 5 * 60_000,
    })),
  });
  return { kinds, results };
};

export const useStockCodeNames = (): StockCodeNames => {
  const { kinds, results } = useCodeValueQueries();
  const entries = kinds.map((kind, index) => {
    const names = new Map(
      (results[index]?.data?.items ?? []).map((value) => [
        value.code,
        codeValueName(GROUPS[kind], value),
      ]),
    );
    return [kind, (code: string) => names.get(code) ?? code] as const;
  });

  return Object.fromEntries(entries) as StockCodeNames;
};

export const useStockCodeList = (): Record<StockCodeKind, string[]> => {
  const { kinds, results } = useCodeValueQueries();

  return Object.fromEntries(
    kinds.map((kind, index) => [
      kind,
      [...(results[index]?.data?.items ?? [])]
        .filter((value) => value.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((value) => value.code),
    ]),
  ) as Record<StockCodeKind, string[]>;
};
