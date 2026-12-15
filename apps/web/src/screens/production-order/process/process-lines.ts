import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { runRequest } from '../../../patterns/request';

export const useProcessLineIds = (
  plantId: number | null,
  processIds: readonly number[],
): UseQueryResult<ReadonlySet<number>> => {
  const { client } = useApiClient();
  const ids = [...new Set(processIds)].sort((left, right) => left - right);

  return useQuery({
    queryKey: ['production-order-process-lines', plantId, ids.join(',')],
    enabled: plantId !== null && ids.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const answers = await Promise.all(
        ids.map((processId) =>
          fetchAllPages((page, size) =>
            runRequest(() =>
              client.GET('/mdm/equipments', {
                params: { query: { plantId: plantId ?? 0, processId, page, size } },
              }),
            ),
          ),
        ),
      );

      return new Set(
        answers.flatMap((answer) =>
          answer.items.flatMap((equipment) =>
            equipment.productionLineId === null || equipment.productionLineId === undefined
              ? []
              : [equipment.productionLineId],
          ),
        ),
      );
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
  processLineIds: ReadonlySet<number> | undefined,
  allLines: boolean,
): { shown: Line[]; canNarrow: boolean } => {
  const matched =
    processLineIds === undefined ? [] : lines.filter((line) => processLineIds.has(line.id));
  const canNarrow = matched.length > 0 && matched.length < lines.length;

  return { shown: canNarrow && !allLines ? matched : [...lines], canNarrow };
};
