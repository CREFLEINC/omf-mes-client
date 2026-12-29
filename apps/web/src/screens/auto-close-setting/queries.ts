import { createIdempotencyKey, type components } from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { useMasterWrite, type MasterWriteResult, type WriteHeaders } from '../../patterns/master';
import {
  ApiRequestError,
  runRequest,
  runRequestWithResponse,
  type ApiCallResult,
} from '../../patterns/request';
import { addDays, todayIn } from '../plant-working-days/working-days';
import {
  INBOUND_POLICY_CODE,
  planPolicyWrite,
  plantPolicies,
  WORK_ORDER_POLICY_CODE,
} from './policy-plan';

type OperationPolicy = components['schemas']['OperationPolicy'];

export const autoCloseSettingKeys = {
  policies: ['auto-close-setting', 'policies'] as const,
  manualCloseCount: (plantId: number) =>
    ['auto-close-setting', 'manual-close-count', plantId] as const,
};

export interface AutoClosePolicies {
  items: OperationPolicy[];
  versions: ReadonlyMap<number, string>;
}

export const useAutoClosePolicies = (): UseQueryResult<AutoClosePolicies> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: autoCloseSettingKeys.policies,
    queryFn: async ({ signal }) => {
      const pages = await Promise.all(
        [INBOUND_POLICY_CODE, WORK_ORDER_POLICY_CODE].map((policyCode) =>
          fetchAllPages((page, size) =>
            runRequest(() =>
              client.GET('/app/operation-policies', {
                params: { query: { policyCode, page, size } },
                signal,
              }),
            ),
          ),
        ),
      );
      const items = pages.flatMap((result) => result.items);
      const since = addDays(todayIn(undefined), -1);
      const versions = new Map<number, string>();
      for (const policy of items.filter((row) => row.effectiveFrom >= since)) {
        const { response } = await runRequestWithResponse(() =>
          client.GET('/app/operation-policies/{operationPolicyId}', {
            params: { path: { operationPolicyId: policy.operationPolicyId } },
            signal,
          }),
        );
        const etag = response.headers.get('ETag');
        if (etag !== null) versions.set(policy.operationPolicyId, etag);
      }
      return { items, versions };
    },
  });
};

const staleConflict = (httpStatus?: number): ApiRequestError =>
  new ApiRequestError(
    { kind: 'conflict', cause: 'user', message: '' },
    httpStatus === undefined ? undefined : { httpStatus },
  );

export interface AutoCloseChange {
  policyCode: OperationPolicy['policyCode'];
  plantId: number;
  enabled: boolean;
  startDate: string;
  today: string;
}

export const useManualCloseCounts = (
  plantIds: readonly number[],
): ReadonlyMap<number, number | undefined> => {
  const { client } = useApiClient();
  const counts = useQueries({
    queries: plantIds.map((plantId) => ({
      queryKey: autoCloseSettingKeys.manualCloseCount(plantId),
      queryFn: async ({ signal }: { signal: AbortSignal }) =>
        (
          await runRequest(() =>
            client.GET('/logistics/inbound-lots', {
              params: { query: { plantId, page: 1, size: 1, autoFinalizeStateCode: 'OFF' } },
              signal,
            }),
          )
        ).page.total,
    })),
  });
  return new Map(plantIds.map((plantId, index) => [plantId, counts[index]?.data]));
};

export const useSaveAutoClose = (
  policies: AutoClosePolicies | undefined,
  onSuccess: () => void,
): MasterWriteResult<AutoCloseChange[]> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const saveOne = async (
    change: AutoCloseChange,
    idempotencyKey: string,
  ): Promise<ApiCallResult<OperationPolicy>> => {
    const plan = planPolicyWrite(
      plantPolicies(policies?.items ?? [], change.policyCode, change.plantId),
      change,
      change.today,
    );
    const valueNumeric = plan.enabled ? 1 : 0;
    if (plan.kind === 'create') {
      const created = await client.POST('/app/operation-policies', {
        params: { header: { 'Idempotency-Key': idempotencyKey } },
        body: {
          policyCode: change.policyCode,
          plantId: change.plantId,
          valueNumeric,
          effectiveFrom: plan.effectiveFrom,
        },
      });
      if (created.response.status === 400) throw staleConflict(400);
      return created;
    }

    const { operationPolicyId, effectiveTo } = plan.policy;
    const version = policies?.versions.get(operationPolicyId);
    if (version === undefined) throw staleConflict();
    return client.PUT('/app/operation-policies/{operationPolicyId}', {
      params: {
        path: { operationPolicyId },
        header: { 'Idempotency-Key': idempotencyKey, 'If-Match': version },
      },
      body: { valueNumeric, effectiveFrom: plan.effectiveFrom, effectiveTo: effectiveTo ?? null },
    });
  };

  return useMasterWrite<AutoCloseChange[], OperationPolicy>({
    request: async (changes, headers: WriteHeaders) => {
      let last: ApiCallResult<OperationPolicy> | undefined;
      let saved = 0;
      let failed = true;
      try {
        for (const [index, change] of changes.entries()) {
          last = await saveOne(
            change,
            index === 0 ? headers['Idempotency-Key'] : createIdempotencyKey(),
          );
          if (last.error !== undefined) return last;
          saved += 1;
        }
        if (last === undefined) throw new Error('바꾼 설정이 없으면 저장하지 않는다.');
        failed = false;
        return last;
      } finally {
        if (failed && saved > 0) {
          void queryClient.invalidateQueries({ queryKey: ['auto-close-setting'] });
        }
      }
    },
    etagPath: null,
    invalidateKeys: [['auto-close-setting']],
    knownFields: [],
    onSuccess,
  });
};
