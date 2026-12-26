import type { MaterialInputCheck } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { currentPlantId } from '../../patterns/plant';
import { runRequest } from '../../patterns/request';
import {
  toOffsetDateTime,
  type Consumption,
  type IssuedLot,
  type Mold,
  type PendingIssue,
  type Requirement,
  type WorkOrder,
  type WorkSession,
} from './model';

type Client = ReturnType<typeof useApiClient>['client'];

const ALL_KEY = ['material-input'] as const;
const PAGE_SIZE = 200;

export const materialInputKeys = {
  all: ALL_KEY,
  orders: () => [...ALL_KEY, 'orders'] as const,
  sessions: (workOrderId: number | null) => [...ALL_KEY, 'sessions', workOrderId] as const,
  board: (workOrderId: number | null) => [...ALL_KEY, 'board', workOrderId] as const,
  order: (workOrderId: number | null) => [...ALL_KEY, 'order', workOrderId] as const,
  mold: (moldId: number | null) => [...ALL_KEY, 'mold', moldId] as const,
  itemSpec: (itemId: number | null) => [...ALL_KEY, 'item-spec', itemId] as const,
};

const fetchOrders = async (client: Client): Promise<WorkOrder[]> => {
  const items: WorkOrder[] = [];

  for (let page = 1; ; page += 1) {
    const data = await runRequest(() =>
      client.GET('/production/work-orders', {
        params: { query: { open: true, sort: 'plannedStartAt,asc', page, size: PAGE_SIZE } },
      }),
    );
    items.push(...data.items);

    if (data.items.length === 0 || items.length >= data.page.total) return items;
  }
};

export const useOpenOrders = (enabled: boolean): UseQueryResult<WorkOrder[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialInputKeys.orders(),
    enabled,
    staleTime: 0,
    queryFn: () => fetchOrders(client),
  });
};

export const useOpenSessions = (workOrderId: number | null): UseQueryResult<WorkSession[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialInputKeys.sessions(workOrderId),
    enabled: workOrderId !== null,
    staleTime: 0,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/production/work-sessions', {
          params: { query: { workOrderId: workOrderId ?? 0, open: true } },
        }),
      );

      return data.items;
    },
  });
};

export const useOrderDetail = (workOrderId: number | null): UseQueryResult<WorkOrder> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialInputKeys.order(workOrderId),
    enabled: workOrderId !== null,
    retry: false,
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
        }),
      ),
  });
};

export const usePlannedMold = (moldId: number | null): UseQueryResult<Mold> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialInputKeys.mold(moldId),
    enabled: moldId !== null,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/molds/{moldId}', { params: { path: { moldId: moldId ?? 0 } } }),
      );

      return data.mold;
    },
  });
};

export const useItemSpec = (itemId: number | null): UseQueryResult<string> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialInputKeys.itemSpec(itemId),
    enabled: itemId !== null,
    staleTime: 300_000,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId: itemId ?? 0 } } }),
      );

      return data.item.erpSpec?.trim() ?? '';
    },
  });
};

export const useMoldSearch = (): ((code: string) => Promise<Mold[]>) => {
  const { client } = useApiClient();

  return async (code) => {
    const plantId = currentPlantId();
    const data = await runRequest(() =>
      client.GET('/mdm/molds', {
        params: { query: { q: code, ...(plantId === null ? {} : { plantId }) } },
      }),
    );

    return data.items;
  };
};

export interface InputBoard {
  requirements: Requirement[];
  issuedLots: IssuedLot[];
  pendingIssues: PendingIssue[];
  consumptions: Consumption[];
}

const fetchConsumptions = async (client: Client, workOrderId: number): Promise<Consumption[]> => {
  const items: Consumption[] = [];

  for (let page = 1; ; page += 1) {
    const data = await runRequest(() =>
      client.GET('/production/material-consumptions', {
        params: { query: { workOrderId, page, size: PAGE_SIZE } },
      }),
    );
    items.push(...data.items);

    if (data.items.length === 0 || items.length >= data.page.total) return items;
  }
};

const fetchBoard = async (client: Client, workOrderId: number): Promise<InputBoard> => {
  const [issued, consumptions] = await Promise.all([
    runRequest(() =>
      client.GET('/production/work-orders/{workOrderId}/issued-lots', {
        params: { path: { workOrderId } },
      }),
    ),
    fetchConsumptions(client, workOrderId),
  ]);

  return {
    requirements: issued.requirements ?? [],
    issuedLots: issued.items,
    pendingIssues: issued.pendingIssues ?? [],
    consumptions,
  };
};

export const useInputBoard = (workOrderId: number | null): UseQueryResult<InputBoard> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialInputKeys.board(workOrderId),
    enabled: workOrderId !== null,
    staleTime: 0,
    queryFn: () => fetchBoard(client, workOrderId ?? 0),
  });
};

export const useFreshBoard = (): ((workOrderId: number) => Promise<InputBoard>) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return (workOrderId) =>
    queryClient.fetchQuery({
      queryKey: materialInputKeys.board(workOrderId),
      staleTime: 0,
      queryFn: () => fetchBoard(client, workOrderId),
    });
};

export const useInputCheck = (): ((
  workOrderId: number,
  lotId: number,
) => Promise<MaterialInputCheck>) => {
  const { client } = useApiClient();

  return (workOrderId, lotId) =>
    runRequest(() =>
      client.GET('/production/work-orders/{workOrderId}/input-check', {
        params: { path: { workOrderId }, query: { lotId } },
      }),
    );
};

export interface RecordInput {
  workOrderId: number;
  workSessionId: number | null;
  itemId: number;
  lotId: number;
  qty: number;
  uomId: number;
  workerNo: string;
  idempotencyKey: string;
}

export const useRecordInput = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: RecordInput): Promise<Consumption> =>
      runRequest(() =>
        client.POST('/production/material-consumptions', {
          params: {
            header: { 'Idempotency-Key': input.idempotencyKey, 'X-Worker-No': input.workerNo },
          },
          body: {
            workOrderId: input.workOrderId,
            ...(input.workSessionId === null ? {} : { workSessionId: input.workSessionId }),
            itemId: input.itemId,
            lotId: input.lotId,
            inputQty: input.qty,
            uomId: input.uomId,
            occurredAt: toOffsetDateTime(new Date()),
            inputPathCode: 'SCAN',
          },
        }),
      ),
    onSettled: (_data, _error, input) =>
      queryClient.invalidateQueries({ queryKey: materialInputKeys.board(input.workOrderId) }),
  });
};

export interface ConfirmMold {
  workOrderId: number;
  workSessionId: number;
  moldId: number;
  workerNo: string;
  idempotencyKey: string;
}

export const useConfirmMold = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: ConfirmMold): Promise<WorkSession> =>
      runRequest(() =>
        client.POST('/production/work-sessions/{workSessionId}:confirm-mold', {
          params: {
            path: { workSessionId: input.workSessionId },
            header: { 'Idempotency-Key': input.idempotencyKey, 'X-Worker-No': input.workerNo },
          },
          body: { moldId: input.moldId, occurredAt: toOffsetDateTime(new Date()) },
        }),
      ),
    onSuccess: (confirmed, input) => {
      queryClient.setQueryData<WorkSession[]>(
        materialInputKeys.sessions(input.workOrderId),
        (before) =>
          before?.map((session) =>
            session.workSessionId === confirmed.workSessionId ? confirmed : session,
          ),
      );
    },
  });
};

export type CancelReason = 'WRONG_LOT' | 'WRONG_QTY';

export interface CancelInput {
  workOrderId: number;
  materialConsumptionId: number;
  reasonCode: CancelReason;
  workerNo: string;
  idempotencyKey: string;
}

export const useCancelInput = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CancelInput) =>
      runRequest(() =>
        client.POST('/production/material-consumptions/{materialConsumptionId}:cancel', {
          params: {
            path: { materialConsumptionId: input.materialConsumptionId },
            header: { 'Idempotency-Key': input.idempotencyKey, 'X-Worker-No': input.workerNo },
          },
          body: {
            reasonCode: input.reasonCode,
            remarks: null,
            occurredAt: toOffsetDateTime(new Date()),
          },
        }),
      ),
    onSettled: (_data, _error, input) =>
      queryClient.invalidateQueries({ queryKey: materialInputKeys.board(input.workOrderId) }),
  });
};
