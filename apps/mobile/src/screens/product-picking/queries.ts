import { readEveryPage } from '@omf-mes/api-client';
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { findLot } from '../../patterns/lots';
import { runRequest } from '../../patterns/request';
import { pickStocksOf, type PickPlaces } from './places';
import {
  chooseLine,
  hasRemaining,
  inTerminalScope,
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
  places: (warehouseId: number, itemId: number) => ['picking-places', warehouseId, itemId] as const,
};

export const shipDay = (today: Date): { from: string; to: string } => {
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = `${String(today.getFullYear())}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  return { from: day, to: day };
};

interface TodayRequests {
  requests: ShipmentRequest[];
  readCount: number;
  isComplete: boolean;
}

const requestsOf = (today: TodayRequests): ShipmentRequest[] => today.requests;

const cutOffReadCountOf = (today: TodayRequests): number | null =>
  today.isComplete ? null : today.readCount;

const useTodayRequestsQuery = <Selected>(
  today: Date,
  select: (data: TodayRequests) => Selected,
): UseQueryResult<Selected> => {
  const { client } = useApiClient();
  const day = shipDay(today);

  return useQuery({
    queryKey: pickingKeys.requests(day.from),
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }): Promise<TodayRequests> => {
      const { rows, complete } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/logistics/shipment-requests', {
            params: { query: { shipDateFrom: day.from, shipDateTo: day.to, page } },
            signal,
          }),
        ),
      );

      return {
        requests: rows.filter((request) => request.completedShipment === null),
        readCount: rows.length,
        isComplete: complete,
      };
    },
    select,
  });
};

export const useTodayRequests = (today: Date): UseQueryResult<ShipmentRequest[]> =>
  useTodayRequestsQuery(today, requestsOf);

export const useCutOffReadCount = (today: Date): number | null =>
  useTodayRequestsQuery(today, cutOffReadCountOf).data ?? null;

const PLACE_PAGE_SIZE = 200;

const stockKeyOf = (line: ShipmentRequestLine): string =>
  `${String(line.warehouse?.warehouseId ?? '')}/${String(line.itemId)}`;

export const usePickPlaces = (
  lines: readonly ShipmentRequestLine[],
): ((line: ShipmentRequestLine) => PickPlaces) => {
  const { client } = useApiClient();
  const wanted = new Map<string, { warehouseId: number; itemId: number }>();

  for (const line of lines) {
    const warehouseId = line.warehouse?.warehouseId;

    if (warehouseId !== undefined && inTerminalScope(line) && hasRemaining(line)) {
      wanted.set(stockKeyOf(line), { warehouseId, itemId: line.itemId });
    }
  }

  const keys = [...wanted.keys()];
  const results = useQueries({
    queries: [...wanted.values()].map(({ warehouseId, itemId }) => ({
      queryKey: pickingKeys.places(warehouseId, itemId),
      staleTime: 0,
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const { rows } = await readEveryPage((page) =>
          runRequest(() =>
            client.GET('/inventory/balances', {
              params: {
                query: { groupBy: 'LOCATION', warehouseId, itemId, page, size: PLACE_PAGE_SIZE },
              },
              signal,
            }),
          ),
        );

        return pickStocksOf(rows);
      },
    })),
  });

  return (line) => {
    const result = results[keys.indexOf(stockKeyOf(line))];

    if (result === undefined || !inTerminalScope(line) || !hasRemaining(line)) {
      return { kind: 'none' };
    }
    if (result.data !== undefined) return { kind: 'ready', stocks: result.data };

    return { kind: result.isError ? 'failed' : 'loading' };
  };
};

const mapCachedRequests = (
  queries: QueryClient,
  change: (request: ShipmentRequest) => ShipmentRequest,
): void => {
  queries.setQueriesData<TodayRequests>({ queryKey: ['picking-requests'] }, (current) =>
    current === undefined ? current : { ...current, requests: current.requests.map(change) },
  );
};

const writeLine = (
  queries: QueryClient,
  shipmentRequestId: number,
  next: ShipmentRequestLine,
): void => {
  mapCachedRequests(queries, (request) =>
    request.shipmentRequestId === shipmentRequestId
      ? {
          ...request,
          lines: request.lines?.map((line) =>
            line.shipmentRequestLineId === next.shipmentRequestLineId ? next : line,
          ),
        }
      : request,
  );
  void queries.invalidateQueries({ queryKey: ['picking-requests'] });
  void queries.invalidateQueries({ queryKey: ['picking-places'] });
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
      mapCachedRequests(queries, (request) => ({
        ...request,
        lines: request.lines?.map((line) => ({
          ...line,
          lots: line.lots.map((each) =>
            each.shipmentRequestLotId === saved.shipmentRequestLotId ? saved : each,
          ),
        })),
      }));
    },
  });
};
