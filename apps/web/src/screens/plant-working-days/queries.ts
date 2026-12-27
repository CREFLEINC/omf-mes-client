import { createIdempotencyKey, type components } from '@omf-mes/api-client';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { useMasterWrite, type MasterWriteResult, type WriteHeaders } from '../../patterns/master';
import {
  ApiRequestError,
  runRequest,
  runRequestWithResponse,
  type ApiCallResult,
} from '../../patterns/request';
import {
  addDays,
  sameDayPolicy,
  todayIn,
  WORKING_DAYS_POLICY_CODE,
  type WeeklyWorkingDays,
} from './working-days';

type Plant = components['schemas']['Plant'];
type OperationPolicy = components['schemas']['OperationPolicy'];

export const plantWorkingDaysKeys = {
  all: ['plant-working-days'] as const,
  plants: ['plant-working-days', 'plants'] as const,
  policies: ['plant-working-days', 'policies'] as const,
};

export interface DataScope {
  businessUnitId: number;
  plantId?: number;
}

export const inDataScope = (plant: Plant, scopes: readonly DataScope[]): boolean =>
  scopes.length === 0 ||
  scopes.some((scope) =>
    scope.plantId !== undefined
      ? scope.plantId === plant.plantId
      : scope.businessUnitId === plant.businessUnitId,
  );

export const usePlants = (scopes: readonly DataScope[]): UseQueryResult<Plant[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: plantWorkingDaysKeys.plants,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/plants', { params: { query: { page, size } }, signal }),
          ),
        )
      ).items,
    select: (plants) =>
      plants
        .filter((plant) => plant.isActive && inDataScope(plant, scopes))
        .sort((left, right) => left.plantCode.localeCompare(right.plantCode)),
  });
};

export interface WorkingDayPolicies {
  items: OperationPolicy[];
  versions: ReadonlyMap<number, string>;
}

const policyPath = (operationPolicyId: number): string =>
  `/app/operation-policies/${String(operationPolicyId)}`;

export const useWorkingDayPolicies = (): UseQueryResult<WorkingDayPolicies> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: plantWorkingDaysKeys.policies,
    queryFn: async ({ signal }) => {
      const items = (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/app/operation-policies', {
              params: { query: { policyCode: WORKING_DAYS_POLICY_CODE, page, size } },
              signal,
            }),
          ),
        )
      ).items;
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

export interface WorkingDaysChange {
  plantId: number;
  days: WeeklyWorkingDays;
  today: string;
}

export const useSaveWorkingDays = (
  policies: WorkingDayPolicies | undefined,
  onSuccess: () => void,
): MasterWriteResult<WorkingDaysChange[]> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const saveOne = async (
    change: WorkingDaysChange,
    idempotencyKey: string,
  ): Promise<ApiCallResult<OperationPolicy>> => {
    const existing = sameDayPolicy(policies?.items ?? [], change.plantId, change.today);
    if (existing === undefined) {
      const created = await client.POST('/app/operation-policies', {
        params: { header: { 'Idempotency-Key': idempotencyKey } },
        body: {
          policyCode: WORKING_DAYS_POLICY_CODE,
          plantId: change.plantId,
          valueNumeric: change.days,
          effectiveFrom: change.today,
        },
      });
      if (created.response.status === 400) throw staleConflict(400);
      return created;
    }

    const version = policies?.versions.get(existing.operationPolicyId);
    if (version === undefined) throw staleConflict();
    return client.PUT('/app/operation-policies/{operationPolicyId}', {
      params: {
        path: { operationPolicyId: existing.operationPolicyId },
        header: { 'Idempotency-Key': idempotencyKey, 'If-Match': version },
      },
      body: {
        valueNumeric: change.days,
        effectiveFrom: existing.effectiveFrom,
        effectiveTo: existing.effectiveTo ?? null,
      },
    });
  };

  return useMasterWrite<WorkingDaysChange[], OperationPolicy>({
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
        if (last === undefined) throw new Error('바꾼 공장이 없으면 저장하지 않는다.');
        failed = false;
        return last;
      } finally {
        if (failed && saved > 0) {
          void queryClient.invalidateQueries({ queryKey: plantWorkingDaysKeys.policies });
        }
      }
    },
    etagPath: null,
    invalidateKeys: [plantWorkingDaysKeys.policies],
    knownFields: [],
    onSuccess,
  });
};
