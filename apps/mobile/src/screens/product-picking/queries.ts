import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { findLot } from '../../patterns/lots';
import { runRequest } from '../../patterns/request';
import {
  chooseLine,
  onlyOutOfScope,
  type ShipmentLotPickResult,
  type ShipmentLotReplaceResult,
  type ShipmentLotUnpickResult,
  type ShipmentRequest,
  type ShipmentRequestLine,
  type ShipmentRequestLot,
  type UnpickReasonCode,
} from './picking';

export const pickingKeys = {
  requests: (day: string) => ['picking-requests', day] as const,
};

export const shipDay = (today: Date): { from: string; to: string } => {
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = `${String(today.getFullYear())}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  return { from: day, to: day };
};

export const useTodayRequests = (today: Date): UseQueryResult<ShipmentRequest[]> => {
  const { client } = useApiClient();
  const day = shipDay(today);

  return useQuery({
    queryKey: pickingKeys.requests(day.from),
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/logistics/shipment-requests', {
          params: { query: { shipDateFrom: day.from, shipDateTo: day.to } },
          signal,
        }),
      );

      return data.items.filter((request) => request.completedShipment === null);
    },
  });
};

const writeLine = (
  queries: QueryClient,
  shipmentRequestId: number,
  next: ShipmentRequestLine,
): void => {
  queries.setQueriesData<ShipmentRequest[]>({ queryKey: ['picking-requests'] }, (current) =>
    current?.map((request) =>
      request.shipmentRequestId === shipmentRequestId
        ? {
            ...request,
            lines: request.lines?.map((line) =>
              line.shipmentRequestLineId === next.shipmentRequestLineId ? next : line,
            ),
          }
        : request,
    ),
  );
  void queries.invalidateQueries({ queryKey: ['picking-requests'] });
};

export class LocalPickRejection extends Error {
  readonly reason: 'notFound' | 'noLine' | 'outOfScope';

  readonly itemId: number | null;

  constructor(reason: 'notFound' | 'noLine' | 'outOfScope', itemId: number | null = null) {
    super(reason);
    this.itemId = itemId;
    this.name = 'LocalPickRejection';
    this.reason = reason;
  }
}

export class PickLineError extends Error {
  readonly line: ShipmentRequestLine;

  constructor(cause: unknown, line: ShipmentRequestLine) {
    super('pick-lot refused', { cause });
    this.name = 'PickLineError';
    this.line = line;
  }
}

export interface PickVariables {
  idempotencyKey: string;
  request: ShipmentRequest;
  lotNo: string;
  workerNo: string;
}

export const usePickLot = (): UseMutationResult<ShipmentLotPickResult, Error, PickVariables> => {
  const { client } = useApiClient();
  const queries = useQueryClient();

  return useMutation({
    mutationFn: async ({ request, lotNo, workerNo, idempotencyKey }: PickVariables) => {
      const lot = await findLot(client, lotNo);

      if (lot === null) {
        throw new LocalPickRejection('notFound');
      }

      const line = chooseLine(request.lines ?? [], lot.itemId);

      if (line === null) {
        throw new LocalPickRejection(
          onlyOutOfScope(request.lines ?? [], lot.itemId) ? 'outOfScope' : 'noLine',
          lot.itemId,
        );
      }

      return runRequest(() =>
        client.POST(
          '/logistics/shipment-requests/{shipmentRequestId}/lines/{shipmentRequestLineId}:pick-lot',
          {
            params: {
              path: {
                shipmentRequestId: request.shipmentRequestId,
                shipmentRequestLineId: line.shipmentRequestLineId,
              },
              header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
            },
            body: { lotNo },
          },
        ),
      ).catch((error: unknown) => {
        throw new PickLineError(error, line);
      });
    },
    onSuccess: (result, { request }) => {
      writeLine(queries, request.shipmentRequestId, result.line);
    },
  });
};

export interface ReplaceVariables {
  idempotencyKey: string;
  shipmentRequestId: number;
  lot: ShipmentRequestLot;
  workerNo: string;
}

export const useReplaceLot = (): UseMutationResult<
  ShipmentLotReplaceResult,
  Error,
  ReplaceVariables
> => {
  const { client } = useApiClient();
  const queries = useQueryClient();

  return useMutation({
    mutationFn: ({ lot, workerNo, idempotencyKey }: ReplaceVariables) =>
      runRequest(() =>
        client.POST('/logistics/shipment-request-lots/{shipmentRequestLotId}:replace', {
          params: {
            path: { shipmentRequestLotId: lot.shipmentRequestLotId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
        }),
      ),
    onSuccess: (result, { shipmentRequestId }) => {
      writeLine(queries, shipmentRequestId, result.line);
    },
    onError: () => {
      void queries.invalidateQueries({ queryKey: ['picking-requests'] });
    },
  });
};

export interface UnpickVariables {
  idempotencyKey: string;
  shipmentRequestId: number;
  lot: ShipmentRequestLot;
  reasonCode: UnpickReasonCode;
  reasonText: string;
  workerNo: string;
}

export const useUnpickLot = (): UseMutationResult<
  ShipmentLotUnpickResult,
  Error,
  UnpickVariables
> => {
  const { client } = useApiClient();
  const queries = useQueryClient();

  return useMutation({
    mutationFn: ({ lot, reasonCode, reasonText, workerNo, idempotencyKey }: UnpickVariables) => {
      const trimmed = reasonText.trim();

      return runRequest(() =>
        client.POST('/logistics/shipment-request-lots/{shipmentRequestLotId}:unpick', {
          params: {
            path: { shipmentRequestLotId: lot.shipmentRequestLotId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: { reasonCode, reasonText: trimmed === '' ? null : trimmed },
        }),
      );
    },
    onSuccess: (result, { shipmentRequestId }) => {
      writeLine(queries, shipmentRequestId, result.line);
    },
    onError: () => {
      void queries.invalidateQueries({ queryKey: ['picking-requests'] });
    },
  });
};

export interface CodeVariables {
  idempotencyKey: string;
  lot: ShipmentRequestLot;
  managementCode: string;
  workerNo: string;
}

export const useSaveManagementCode = (): UseMutationResult<
  ShipmentRequestLot,
  Error,
  CodeVariables
> => {
  const { client } = useApiClient();
  const queries = useQueryClient();

  return useMutation({
    mutationFn: ({ lot, managementCode, workerNo, idempotencyKey }: CodeVariables) => {
      const trimmed = managementCode.trim();

      return runRequest(() =>
        client.PUT('/logistics/shipment-request-lots/{shipmentRequestLotId}/management-code', {
          params: {
            path: { shipmentRequestLotId: lot.shipmentRequestLotId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: { managementCode: trimmed === '' ? null : trimmed },
        }),
      );
    },
    onSuccess: (saved) => {
      queries.setQueriesData<ShipmentRequest[]>({ queryKey: ['picking-requests'] }, (current) =>
        current?.map((request) => ({
          ...request,
          lines: request.lines?.map((line) => ({
            ...line,
            lots: line.lots.map((each) =>
              each.shipmentRequestLotId === saved.shipmentRequestLotId ? saved : each,
            ),
          })),
        })),
      );
    },
  });
};
