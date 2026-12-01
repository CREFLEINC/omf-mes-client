import type { MaterialConfirmations } from './process/release-materials';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import type { BulkOutcome } from '../../patterns/bulk-result';
import { runRequest, toApiError } from '../../patterns/request';
import {
  apiErrorText,
  forecastRelease,
  invalidateFlow,
  releaseWorkOrder,
  unreleasedWorkOrdersOf,
  type ReleaseForecast,
} from './release-runner';
import { reasonLabel } from './worklist-chips';
import { processPath } from './worklist-filters';

const t = messages.erpWorkOrderFlow;

export type BulkKind = 'release' | 'autoPlan';

export interface BulkTarget {
  productionOrderId: number;
  productionOrderNo: string;
  displayNumber?: string;
  /** 배포 확인 자재의 가용 수량을 셀 공장(omf-all-around#320). */
  plantId?: number | null;
}

export interface BulkRun {
  kind: BulkKind;
  outcomes: BulkOutcome[];
}

const outcomeOf = (
  target: BulkTarget,
  status: BulkOutcome['status'],
  reason: string | null,
  items?: { done: number; total: number },
): BulkOutcome => ({
  id: String(target.productionOrderId),
  label: target.displayNumber ?? target.productionOrderNo,
  status,
  reason,
  ...(items === undefined ? {} : { items }),
  ...(status === 'processed' ? {} : { fixHref: processPath(target.productionOrderNo) }),
});

/** 확인 창 예고: ERP W/O마다 배포될 W/O 수. 실행과 같은 판정이다(C-18). */
export interface ForecastEntry extends BulkTarget {
  forecast: ReleaseForecast | null;
  error: string | null;
}

export const forecastStatus = (entry: ForecastEntry): BulkOutcome['status'] => {
  if (entry.forecast === null) return 'failed';
  if (entry.forecast.total === 0 || entry.forecast.ready === 0) return 'skipped';
  return entry.forecast.ready < entry.forecast.total ? 'partial' : 'processed';
};

interface BulkState {
  run: BulkRun | null;
  isRunning: boolean;
}

const IDLE: BulkState = { run: null, isRunning: false };

/**
 * 실행 상태와 결과는 화면 상태가 아니라 쿼리 캐시에 둔다. 실행 중에 다른 화면으로 갔다 돌아와도 진행과 결과가
 * 남는다. `production-orders` 접두를 쓰지 않아 배포 뒤 무효화가 결과를 지우지 않는다.
 */
const BULK_STATE_KEY = ['worklist-bulk-state'] as const;

/**
 * 작업함 일괄 동작(C-17, C-18). 고른 ERP W/O마다 차례로 실행하고, 한 건이 실패해도 나머지를 계속한다.
 * 결과는 ERP W/O 단위로 세고, W/O 일부만 배포되면 「일부 처리」다.
 */
export const useWorklistBulk = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const { data: state } = useQuery({
    queryKey: BULK_STATE_KEY,
    queryFn: () => queryClient.getQueryData<BulkState>(BULK_STATE_KEY) ?? IDLE,
    initialData: IDLE,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const setState = useCallback(
    (next: BulkState) => queryClient.setQueryData(BULK_STATE_KEY, next),
    [queryClient],
  );

  const forecast = useCallback(
    async (targets: readonly BulkTarget[]): Promise<ForecastEntry[]> => {
      const entries: ForecastEntry[] = [];
      for (const target of targets) {
        try {
          entries.push({
            ...target,
            forecast: await forecastRelease(client, queryClient, target.productionOrderId),
            error: null,
          });
        } catch (cause) {
          entries.push({ ...target, forecast: null, error: apiErrorText(toApiError(cause)) });
        }
      }
      return entries;
    },
    [client, queryClient],
  );

  const releaseOrder = useCallback(
    async (target: BulkTarget, materials?: MaterialConfirmations): Promise<BulkOutcome> => {
      try {
        const workOrders = await unreleasedWorkOrdersOf(client, target.productionOrderId);
        if (workOrders.length === 0)
          return outcomeOf(target, 'skipped', t.bulk.outcomeReasons.noWorkOrders, {
            done: 0,
            total: 0,
          });
        const attempts = [];
        for (const workOrder of workOrders)
          attempts.push(
            await releaseWorkOrder(
              client,
              queryClient,
              workOrder,
              null,
              undefined,
              materials?.[workOrder.workOrderId],
            ),
          );
        const released = attempts.filter((item) => item.status === 'released').length;
        const items = { done: released, total: attempts.length };
        const firstIssue = attempts.find((item) => item.status !== 'released');
        if (firstIssue === undefined) return outcomeOf(target, 'processed', null, items);
        const reason = `${firstIssue.workOrderNo} ${firstIssue.reason ?? ''}`.trim();
        if (released > 0) return outcomeOf(target, 'partial', reason, items);
        return outcomeOf(
          target,
          attempts.some((item) => item.status === 'failed') ? 'failed' : 'skipped',
          reason,
          items,
        );
      } catch (cause) {
        return outcomeOf(target, 'failed', apiErrorText(toApiError(cause)));
      }
    },
    [client, queryClient],
  );

  const autoPlanOrder = useCallback(
    async (target: BulkTarget): Promise<BulkOutcome> => {
      try {
        const result = await runRequest(() =>
          client.POST('/planning/production-orders/{productionOrderId}:auto-plan', {
            params: {
              path: { productionOrderId: target.productionOrderId },
              header: { 'Idempotency-Key': createIdempotencyKey() },
            },
          }),
        );
        const reason = [...new Set(result.reasons.map(reasonLabel))].join(', ');
        if (result.outcome === 'CONFIRMED')
          return { ...outcomeOf(target, 'processed', reason || null), resultCode: result.outcome };
        if (result.outcome === 'DRAFT')
          return {
            ...outcomeOf(target, 'skipped', reason || t.bulk.outcomeReasons.draft),
            resultCode: result.outcome,
          };
        return {
          ...outcomeOf(target, 'skipped', reason || '생산계획과 기준정보를 확인하세요.'),
          resultCode: result.outcome,
        };
      } catch (cause) {
        return outcomeOf(target, 'failed', apiErrorText(toApiError(cause)));
      }
    },
    [client],
  );

  const start = useCallback(
    async (kind: BulkKind, targets: readonly BulkTarget[], materials?: MaterialConfirmations) => {
      setState({ run: null, isRunning: true });
      const outcomes: BulkOutcome[] = [];
      for (const target of targets) {
        outcomes.push(
          kind === 'release' ? await releaseOrder(target, materials) : await autoPlanOrder(target),
        );
      }
      await invalidateFlow(queryClient);
      setState({ run: { kind, outcomes }, isRunning: false });
    },
    [autoPlanOrder, queryClient, releaseOrder, setState],
  );

  return {
    run: state.run,
    isRunning: state.isRunning,
    start,
    forecast,
    clear: () => setState(IDLE),
  };
};
