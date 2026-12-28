import {
  getItem,
  createIdempotencyKey,
  type ApiClient,
  type ApiError,
  type components,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { QueryClient } from '@tanstack/react-query';

import { fetchAllPages } from '../../patterns/fetch-all-pages';
import {
  ApiRequestError,
  runRequest,
  runRequestWithResponse,
  toApiError,
} from '../../patterns/request';
import { toWorkOrderReleaseFact, type WorkOrderReleaseFact } from '../work-order-release/queries';
import { requiredAssignmentFields } from '../work-order/assignment-model';
import { productionOrderItemKeys } from './item-lookups';
import { isPastPlanningDate, pastPlanningDateMessage } from './process/planning-date-policy';
import type { MaterialConfirmation } from './process/release-materials';

const t = messages.erpWorkOrderFlow.bulk.outcomeReasons;

type Client = ApiClient['client'];

type WorkOrderReleaseResult = components['schemas']['WorkOrderReleaseResult'];
export type ReleaseMaterialReadiness = NonNullable<WorkOrderReleaseResult['materialReadiness']>;

export const RELEASE_BLOCK_CODES = [
  'PRODUCTION_WAREHOUSE_MISSING',
  'PRODUCTION_FLOOR_LOCATION_MISSING',
] as const;

export type ReleaseAttemptStatus = 'released' | 'skipped' | 'failed';

export interface ReleaseTarget {
  workOrderId: number;
  workOrderNo: string;
  plantId?: number | null;
  orderQty?: number;
}

export interface ReleaseAttempt extends ReleaseTarget {
  status: ReleaseAttemptStatus;
  reason: string | null;
  blocks?: string[];
  materialErrors?: { field?: string; message: string }[];
  readiness?: ReleaseMaterialReadiness;
  materialIssueRequests?: WorkOrderReleaseResult['materialIssueRequests'];
}

export const releaseBlocksOf = (error: ApiError): string[] => {
  if (error.kind !== 'validation') return [];
  const codes = new Set(error.errors.map((item) => item.code));
  return RELEASE_BLOCK_CODES.filter((code) => codes.has(code));
};

export const apiErrorText = (error: ApiError): string => {
  if (error.kind === 'validation' || error.kind === 'stateLocked') {
    return (
      error.errors
        .map((item) => item.message)
        .filter((m) => m.trim() !== '')
        .join(' ') || t.failed
    );
  }
  if (error.kind === 'conflict') return error.message;
  if (error.kind === 'http') return error.message ?? t.failed;
  return messages.httpError.description;
};

export type ReleaseVerdict = { ready: true; lotSize: number } | { ready: false; reason: string };

export const judgeRelease = (
  fact: WorkOrderReleaseFact,
  item: { baseUomId: number; defaultProductionLotSize?: number | null },
  lotSize: number | null,
): ReleaseVerdict => {
  if (requiredAssignmentFields(fact).some((field) => fact[field] === null)) {
    return { ready: false, reason: t.setupMissing };
  }
  if (lotSize !== null) return { ready: true, lotSize };
  const fallback = item.defaultProductionLotSize ?? null;
  if (fallback === null || fallback <= 0 || item.baseUomId !== fact.uomId) {
    return { ready: false, reason: t.noLotSize };
  }
  return { ready: true, lotSize: fallback };
};

interface Inspection {
  fact: WorkOrderReleaseFact;
  etag: string | null;
  verdict: ReleaseVerdict;
}

const inspect = async (
  client: Client,
  queryClient: QueryClient,
  workOrderId: number,
  lotSize: number | null,
): Promise<Inspection> => {
  const detail = await runRequestWithResponse(() =>
    client.GET('/production/work-orders/{workOrderId}', { params: { path: { workOrderId } } }),
  );
  const fact = toWorkOrderReleaseFact(detail.data);
  if (
    !['CANCELLED', 'RELEASED', 'IN_PROGRESS', 'SUSPENDED', 'COMPLETED', 'CLOSED'].includes(
      fact.statusCode,
    )
  ) {
    const plan = await runRequest(() =>
      client.GET('/planning/production-plans/{productionPlanId}', {
        params: { path: { productionPlanId: detail.data.productionPlanId } },
      }),
    );
    if (isPastPlanningDate(plan.planDate))
      return {
        fact,
        etag: detail.response.headers.get('ETag'),
        verdict: { ready: false, reason: pastPlanningDateMessage() },
      };
  }

  const item = await queryClient.fetchQuery({
    queryKey: productionOrderItemKeys.detail(fact.itemId),
    queryFn: () => runRequest(() => getItem(client, fact.itemId)),
  });
  return {
    fact,
    etag: detail.response.headers.get('ETag'),
    verdict: judgeRelease(fact, item.item, lotSize),
  };
};

export const releaseWorkOrder = async (
  client: Client,
  queryClient: QueryClient,
  target: ReleaseTarget,
  lotSize: number | null,
  idempotencyKey: string = createIdempotencyKey(),
  materialUomConfirmations?: MaterialConfirmation[],
): Promise<ReleaseAttempt> => {
  const outcome = (status: ReleaseAttemptStatus, reason: string | null): ReleaseAttempt => ({
    ...target,
    status,
    reason,
  });
  try {
    const { etag, verdict, fact } = await inspect(client, queryClient, target.workOrderId, lotSize);
    if (fact.statusCode === 'CANCELLED')
      return outcome('skipped', messages.erpWorkOrderFlow.internalOrder.cancelledNotReleasable);
    if (
      fact.releasedAt ||
      ['RELEASED', 'IN_PROGRESS', 'COMPLETED', 'CLOSED', 'SUSPENDED'].includes(fact.statusCode)
    )
      return outcome('released', null);
    if (!verdict.ready) return outcome('skipped', verdict.reason);
    if (etag === null) return outcome('failed', messages.save.staleToken);
    const released = await runRequest(() =>
      client.POST('/production/work-orders/{workOrderId}:release', {
        params: {
          path: { workOrderId: target.workOrderId },
          header: { 'Idempotency-Key': idempotencyKey, 'If-Match': etag },
        },
        body: {
          lotSize: verdict.lotSize,
          ...(materialUomConfirmations ? { materialUomConfirmations } : {}),
        },
      }),
    );
    return {
      ...outcome('released', null),
      ...(released.materialReadiness === undefined
        ? {}
        : { readiness: released.materialReadiness }),
      materialIssueRequests: released.materialIssueRequests,
    };
  } catch (cause) {
    const error = toApiError(cause);
    const blocks = releaseBlocksOf(error);
    if (
      error.kind === 'validation' &&
      error.errors.some((item) => item.field?.startsWith('materialUomConfirmations'))
    )
      return {
        ...outcome('failed', apiErrorText(error)),
        materialErrors: error.errors.map((item) => ({ field: item.field, message: item.message })),
      };
    return blocks.length === 0
      ? outcome('failed', apiErrorText(error))
      : { ...outcome('failed', apiErrorText(error)), blocks };
  }
};

const RELEASE_PENDING_STATUSES: readonly string[] = ['PLANNED', 'CONFIRMED'];

export const unreleasedWorkOrdersOf = async (
  client: Client,
  productionOrderId: number,
): Promise<ReleaseTarget[]> => {
  const list = await fetchAllPages((page, size) =>
    runRequest(() =>
      client.GET('/production/work-orders', {
        params: { query: { productionOrderId, released: false, page, size } },
      }),
    ),
  );
  if (list.truncated)
    throw new ApiRequestError({
      kind: 'validation',
      errors: [
        {
          scope: 'field',
          field: 'planDate',
          code: 'INVALID',
          message: messages.erpWorkOrderFlow.internalOrder.workOrdersIncomplete,
        },
      ],
    });
  const pendingPlanIds = new Set(
    list.items
      .filter((item) => RELEASE_PENDING_STATUSES.includes(item.statusCode))
      .map((item) => item.productionPlanId),
  );
  if (pendingPlanIds.size) {
    const plans = await fetchAllPages((page, size) =>
      runRequest(() =>
        client.GET('/planning/production-plans', {
          params: { query: { productionOrderId, page, size } },
        }),
      ),
    );
    if (
      plans.truncated ||
      [...pendingPlanIds].some((id) => !plans.items.some((plan) => plan.productionPlanId === id))
    )
      throw new ApiRequestError({
        kind: 'validation',
        errors: [
          {
            scope: 'field',
            field: 'planDate',
            code: 'INVALID',
            message: messages.erpWorkOrderFlow.internalOrder.plansIncomplete,
          },
        ],
      });
    if (
      plans.items.some(
        (plan) =>
          (pendingPlanIds.has(plan.productionPlanId) || plan.confirmedAt == null) &&
          isPastPlanningDate(plan.planDate),
      )
    )
      throw new ApiRequestError({
        kind: 'validation',
        errors: [
          { scope: 'field', field: 'planDate', code: 'RANGE', message: pastPlanningDateMessage() },
        ],
      });
  }
  return list.items
    .filter((item) => RELEASE_PENDING_STATUSES.includes(item.statusCode))
    .map((item) => ({
      workOrderId: item.workOrderId,
      workOrderNo: item.workOrderNo,
      orderQty: item.orderQty,
    }));
};

export interface ReleaseForecast {
  targets?: ReleaseTarget[];
  total: number;
  ready: number;
  firstBlocked: { workOrderNo: string; reason: string } | null;
}

export const forecastRelease = async (
  client: Client,
  queryClient: QueryClient,
  productionOrderId: number,
): Promise<ReleaseForecast> => {
  const targets = await unreleasedWorkOrdersOf(client, productionOrderId);
  const forecast: ReleaseForecast = {
    targets: [],
    total: targets.length,
    ready: 0,
    firstBlocked: null,
  };
  for (const target of targets) {
    const { verdict } = await inspect(client, queryClient, target.workOrderId, null);
    if (verdict.ready) {
      forecast.ready += 1;
      forecast.targets!.push(target);
    } else if (forecast.firstBlocked === null) {
      forecast.firstBlocked = { workOrderNo: target.workOrderNo, reason: verdict.reason };
    }
  }
  return forecast;
};

export const invalidateFlow = async (queryClient: QueryClient) => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['production-orders'] }),
    queryClient.invalidateQueries({ queryKey: ['production-plans'] }),
    queryClient.invalidateQueries({ queryKey: ['work-orders'] }),
    queryClient.invalidateQueries({ queryKey: ['work-order-release'] }),
  ]);
  void queryClient.invalidateQueries({ queryKey: ['planning', 'material-availability'] });
};
