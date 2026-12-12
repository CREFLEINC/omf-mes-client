import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];
type ReadinessCode = components['schemas']['InspectionPlanReadiness']['readinessCode'];

const CHUNK = 200;

const fetchMissingItemIds = async (
  client: Client,
  itemIds: readonly number[],
  effectiveDate: string,
): Promise<ReadonlySet<number>> => {
  const chunks: number[][] = [];

  for (let at = 0; at < itemIds.length; at += CHUNK) chunks.push(itemIds.slice(at, at + CHUNK));

  const answers = await Promise.all(
    chunks.map((chunk) =>
      runRequest(() =>
        client.GET('/quality/inspection-plans:readiness', {
          params: { query: { inspectionTypeCode: 'OQC', itemIds: chunk, effectiveDate } },
        }),
      ),
    ),
  );
  const missing: ReadinessCode = 'MISSING';

  return new Set(
    answers.flatMap((answer) =>
      answer.items.filter((row) => row.readinessCode === missing).map((row) => row.itemId),
    ),
  );
};

const queryKeyOf = (itemIds: readonly number[], effectiveDate: string) =>
  ['shipment-request-create-lookups', 'oqc-readiness', effectiveDate, itemIds.join(',')] as const;

export interface OqcReadiness {
  isMissing: (itemId: string) => boolean;
  ensure: () => Promise<ReadonlySet<number> | null>;
}

export const useOqcReadiness = (
  itemIds: readonly string[],
  effectiveDate: string,
): OqcReadiness => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const ids = [...new Set(itemIds.filter((id) => id !== '').map(Number))]
    .filter((id) => Number.isInteger(id) && id > 0)
    .sort((a, b) => a - b);
  const enabled = ids.length > 0 && effectiveDate !== '';
  const queryKey = queryKeyOf(ids, effectiveDate);
  const queryFn = () => fetchMissingItemIds(client, ids, effectiveDate);

  const query = useQuery({ queryKey, queryFn, enabled });

  return {
    isMissing: (itemId) => query.data?.has(Number(itemId)) ?? false,
    ensure: async () => {
      if (!enabled) return new Set<number>();

      try {
        return await queryClient.fetchQuery({ queryKey, queryFn });
      } catch {
        return null;
      }
    },
  };
};
