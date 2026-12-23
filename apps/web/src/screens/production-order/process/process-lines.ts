import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { runRequest } from '../../../patterns/request';

/** own: 이 공정의 설비가 놓인 라인 · other: 다른 공정의 설비만 놓인 라인 */
export interface ProcessLineIds {
  own: ReadonlySet<number>;
  other: ReadonlySet<number>;
}

export const useProcessLineIds = (
  plantId: number | null,
  processIds: readonly number[],
): UseQueryResult<ProcessLineIds> => {
  const { client } = useApiClient();
  const ids = [...new Set(processIds)].sort((left, right) => left - right);

  return useQuery({
    queryKey: ['production-order-process-lines', plantId, ids.join(',')],
    enabled: plantId !== null && ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { items } = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipments', {
            params: { query: { plantId: plantId ?? 0, page, size } },
          }),
        ),
      );
      const own = new Set<number>();
      const other = new Set<number>();
      for (const { processId, productionLineId } of items) {
        if (processId == null || productionLineId == null) continue;
        (ids.includes(processId) ? own : other).add(productionLineId);
      }
      for (const lineId of own) other.delete(lineId);

      return { own, other };
    },
  });
};

export interface LineScope {
  allLines: boolean;
  canNarrow: boolean;
  onToggle: () => void;
}

export const scopeLines = <Line extends { id: number }>(
  lines: readonly Line[],
  processLineIds: ProcessLineIds | undefined,
  allLines: boolean,
): { shown: Line[]; canNarrow: boolean } => {
  const own = lines.filter((line) => processLineIds?.own.has(line.id));
  const matched =
    own.length > 0 || processLineIds === undefined
      ? own
      : lines.filter((line) => !processLineIds.other.has(line.id));
  const canNarrow = matched.length > 0 && matched.length < lines.length;

  return { shown: canNarrow && !allLines ? matched : [...lines], canNarrow };
};
