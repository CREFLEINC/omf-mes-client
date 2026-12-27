import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { Mold, OperationPolicyEffective } from './types';

export const toolUsageKeys = {
  all: ['tool-usage'] as const,
  tools: ['tool-usage', 'tool-by-code'] as const,
  toolByCode: (code: string) => ['tool-usage', 'tool-by-code', code] as const,
  policy: (policyCode: string) => ['tool-usage', 'policy', policyCode] as const,
};

const TOOL_SEARCH_SIZE = 20;

export interface ToolLookup {
  tool: Mold | null;
}

export const useToolByCode = (code: string): UseQueryResult<ToolLookup> => {
  const { client } = useApiClient();
  const trimmed = code.trim();

  return useQuery({
    queryKey: toolUsageKeys.toolByCode(trimmed),
    enabled: trimmed !== '',
    queryFn: async ({ signal }): Promise<ToolLookup> => {
      const response = await runRequest(() =>
        client.GET('/mdm/molds', {
          params: { query: { q: trimmed, size: TOOL_SEARCH_SIZE } },
          signal,
        }),
      );

      const exact = response.items.filter((item) => item.moldCode === trimmed);

      return { tool: exact.length === 1 ? (exact[0] ?? null) : null };
    },
  });
};

export const useOperationPolicy = (
  policyCode: 'SHOT_CONVERSION_ENABLED' | 'SHOT_CONVERSION_RATIO',
): UseQueryResult<OperationPolicyEffective> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: toolUsageKeys.policy(policyCode),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/operation-policies/effective', {
          params: { query: { policyCode } },
          signal,
        }),
      ),
  });
};
