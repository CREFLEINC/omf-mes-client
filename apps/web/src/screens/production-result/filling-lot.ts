import {
  createIdempotencyKey,
  type ApiClient,
  type ApiError,
  type components,
} from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest, toApiError } from '../../patterns/request';
import { carriedQtyOf, foreignLotIds, ownQtyOnLot } from './carried-lot';
import { lotSizeOf } from './new-lot';
import { useResultOverCheck, type ResultCheck } from './over-check';
import { RESULT_PAGE_SIZE } from './result-page-size';
import { buildSaveBody } from './save-request';
import type { ProductionResultCreate, WorkOrder } from './types';

type Lot = components['schemas']['Lot'];

export interface FillingLot {
  lotId: number | null;
  lotNo: string | null;
  lotSize: number;
  position: number | null;
  carriedQty: number;
  ownQty: number;
}

export const lotPositionOf = (
  lotId: number,
  ownLots: readonly Pick<Lot, 'lotId' | 'parentLotId'>[],
  foreignIds: readonly number[],
): number | null => {
  const ownIds = ownLots
    .filter((lot) => (lot.parentLotId ?? null) === null)
    .map((lot) => lot.lotId)
    .sort((a, b) => a - b);
  const carriedIds = new Set(foreignIds);
  if (!ownIds.includes(lotId)) carriedIds.add(lotId);
  const index = [...[...carriedIds].sort((a, b) => a - b), ...ownIds].indexOf(lotId);

  return index < 0 ? null : index + 1;
};

const newFillingLot = (
  workOrder: WorkOrder | undefined,
  ownLots: readonly Pick<Lot, 'lotId' | 'parentLotId'>[],
  foreignIds: readonly number[],
): FillingLot | null => {
  const lotSize = lotSizeOf(workOrder);
  const judgment = workOrder?.progress?.completionJudgmentCode;
  if (lotSize === null || judgment === 'NORMAL' || judgment === 'OVER') return null;
  const madeCount = ownLots.filter((lot) => (lot.parentLotId ?? null) === null).length;

  return {
    lotId: null,
    lotNo: null,
    lotSize,
    position: madeCount + foreignIds.length + 1,
    carriedQty: 0,
    ownQty: 0,
  };
};

const fetchFillingLot = async (
  client: ApiClient['client'],
  workOrderId: number,
  workOrder: WorkOrder | undefined,
  signal: AbortSignal,
): Promise<FillingLot | null> => {
  const current = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { workOrderId, currentOnly: true } }, signal }),
  );
  const lotId = current.items[0]?.lotId;
  if (lotId === undefined && lotSizeOf(workOrder) === null) return null;

  const [detail, results, lots] = await Promise.all([
    lotId === undefined
      ? null
      : runRequest(() =>
          client.GET('/trace/lots/{lotId}', {
            params: { path: { lotId }, query: { withProgress: true } },
            signal,
          }),
        ),
    runRequest(() =>
      client.GET('/production/production-results', {
        params: { query: { workOrderId, latestOnly: true, page: 1, size: RESULT_PAGE_SIZE } },
        signal,
      }),
    ),
    fetchAllPages((page, size) =>
      runRequest(() =>
        client.GET('/trace/lots', { params: { query: { workOrderId, page, size } }, signal }),
      ),
    ),
  ]);
  const foreignIds = foreignLotIds(results.items, lots.items);
  if (lotId === undefined || detail === null) {
    return newFillingLot(workOrder, lots.items, foreignIds);
  }
  const ownQty = ownQtyOnLot(results.items, lotId);

  return {
    lotId,
    lotNo: detail.lot.lotNo,
    lotSize: detail.lot.initialQty,
    position: lotPositionOf(lotId, lots.items, foreignIds),
    carriedQty: carriedQtyOf(detail.lot.progress?.goodQty ?? 0, ownQty),
    ownQty,
  };
};

export const useFillingLot = (
  workOrderId: number,
  workOrder: WorkOrder | undefined,
  enabled: boolean,
): UseQueryResult<FillingLot | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['production-flow', 'close-filling-lot', workOrderId] as const,
    enabled: enabled && workOrder !== undefined,
    staleTime: 0,
    queryFn: ({ signal }) => fetchFillingLot(client, workOrderId, workOrder, signal),
  });
};

export const useFillCheck = (
  workOrderId: number,
  addedQty: number | null,
): UseQueryResult<ResultCheck | null> => {
  const check = useResultOverCheck();

  return useQuery({
    queryKey: ['production-flow', 'close-fill-check', workOrderId, addedQty] as const,
    enabled: addedQty !== null && addedQty > 0,
    staleTime: 0,
    queryFn: () => check({ workOrderId, goodQty: addedQty ?? 0 }),
  });
};

export interface FillSave {
  workOrderId: number;
  workerNo: string;
  lotId: number | null;
  uomId: number;
  addedQty: number;
  session: { workSessionId: number; equipmentId?: number; moldId?: number } | null;
}

export const useFillSave = (): ((save: FillSave) => Promise<ApiError | null>) => {
  const { client } = useApiClient();
  const attempt = useRef<{ signature: string; key: string; body: ProductionResultCreate } | null>(
    null,
  );

  return useCallback(
    async (save) => {
      const signature = [save.workOrderId, save.workerNo, save.lotId, save.addedQty].join('|');
      if (attempt.current?.signature !== signature) {
        attempt.current = {
          signature,
          key: createIdempotencyKey(),
          body: buildSaveBody({
            workOrderId: save.workOrderId,
            lotId: save.lotId,
            makesLot: save.lotId === null,
            uomId: save.uomId,
            goodQty: save.addedQty,
            draft: { goodQty: String(save.addedQty), remarks: '' },
            occurredAt: new Date().toISOString(),
            session: save.session,
          }),
        };
      }
      const { key, body } = attempt.current;

      try {
        await runRequest(() =>
          client.POST('/production/production-results', {
            params: { header: { 'Idempotency-Key': key, 'X-Worker-No': save.workerNo } },
            body,
          }),
        );

        return null;
      } catch (error) {
        return toApiError(error);
      }
    },
    [client],
  );
};
