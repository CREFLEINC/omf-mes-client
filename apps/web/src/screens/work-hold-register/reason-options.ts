import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { masterName } from '../../patterns/master-name';
import { HOLD_REASON_GROUP_CODE } from './codes';
import { readHoldReasons, writeHoldReasons, type HoldReason as CachedReason } from './reason-cache';

export interface HoldReason {
  code: string;
  name: string;
}

export const holdReasonKeys = {
  values: ['work-hold-register', 'reasons'] as const,
};

const EMPTY_REASONS: HoldReason[] = [];

export interface HoldReasonsResult {
  reasons: HoldReason[];
  truncated: boolean;
  fromCache: boolean;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

interface ReasonPage {
  reasons: HoldReason[];
  truncated: boolean;
  fromCache: boolean;
}

export const useHoldReasons = (): HoldReasonsResult => {
  const { client } = useApiClient();

  const query = useQuery<ReasonPage>({
    queryKey: holdReasonKeys.values,
    queryFn: async (context): Promise<ReasonPage> => {
      try {
        const data = await fetchCodeValueList(context, client, {
          codeGroupCode: HOLD_REASON_GROUP_CODE,
        });

        const reasons = data.items.map((item) => ({
          code: item.code,
          name: masterName(item, item.codeName),
        }));

        await writeHoldReasons(reasons, new Date().toISOString());

        return { reasons, truncated: data.page.total > data.items.length, fromCache: false };
      } catch (error) {
        const cached: CachedReason[] | null = await readHoldReasons();

        if (cached === null) throw error;

        return { reasons: cached, truncated: false, fromCache: true };
      }
    },
  });

  const data = query.data;

  return {
    reasons: data?.reasons ?? EMPTY_REASONS,
    truncated: data?.truncated ?? false,
    fromCache: data?.fromCache ?? false,
    isLoading: query.isPending,
    isError: query.isError,
    refetch: () => {
      void query.refetch();
    },
  };
};
