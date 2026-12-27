import type { ApiClient } from '@omf-mes/api-client';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
  type UseInfiniteQueryResult,
  type UseQueryResult,
  useQueryClient,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import { workerLookupKey } from '../../patterns/worker-lookup';
import type {
  InspectionRequest,
  Terminal,
  WorkOrder,
  WorkOrderListResponse,
  WorkSession,
  WorkSessionWorker,
} from './types';
import type { Shift } from './shift';
import { EMERGENCY_WORK_ORDER_TYPE_CODE } from './work-order-type';
import type { ListOrder } from '../../patterns/pop-list-order';
import { localName } from '../../patterns/master-name';
import { fetchUomList } from '../../patterns/uom-list';

type Client = ApiClient['client'];

const ALL_KEY = ['work-start'] as const;

export const LIST_SIZE = 20;

const sortOf = (order: ListOrder) =>
  order === 'newest' ? ('plannedStartAt,desc' as const) : ('plannedStartAt,asc' as const);

export const workStartKeys = {
  all: ALL_KEY,
  terminal: (terminalId: number) => [...ALL_KEY, 'terminal', terminalId] as const,
  workOrders: (equipmentId: number | null, includeUnplanned: boolean, order: ListOrder) =>
    [...ALL_KEY, 'work-orders', equipmentId, includeUnplanned, order] as const,
  emergencyWorkOrders: (order: ListOrder) => [...ALL_KEY, 'emergency-work-orders', order] as const,
  equipments: (plantId: number) => [...ALL_KEY, 'equipments', plantId] as const,
  openSession: (workOrderId: number) => [...ALL_KEY, 'open-session', workOrderId] as const,
  worker: workerLookupKey,
  pendingPqc: (workOrderId: number) => [...ALL_KEY, 'pending-pqc', workOrderId] as const,
  uoms: () => [...ALL_KEY, 'uoms'] as const,
  shifts: () => [...ALL_KEY, 'shifts'] as const,
  sessionWorkers: (workSessionId: number) =>
    [...ALL_KEY, 'session-workers', workSessionId] as const,
};

const PQC_TYPE_CODE = 'PQC';

export const useTerminal = (terminalId: number | null): UseQueryResult<Terminal> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.terminal(terminalId ?? 0),
    enabled: terminalId !== null,
    queryFn: ({ signal }) => {
      if (terminalId === null) throw new Error('단말을 모르면 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', { params: { path: { terminalId } }, signal }),
      );
    },
  });
};

const fetchWorkOrders = (
  client: Client,
  equipmentId: number | null,
  includeUnplanned: boolean,
  page: number,
  order: ListOrder,
): Promise<WorkOrderListResponse> =>
  runRequest(() =>
    client.GET('/production/work-orders', {
      params: {
        query: {
          open: true,
          withProgress: true,
          ...(equipmentId === null
            ? {}
            : {
                plannedEquipmentId: equipmentId,
                ...(includeUnplanned ? { includeUnplannedEquipment: true } : {}),
              }),
          excludeWorkOrderTypeCode: EMERGENCY_WORK_ORDER_TYPE_CODE,
          sort: sortOf(order),
          page,
          size: LIST_SIZE,
        },
      },
    }),
  );

export interface WorkOrderRows {
  items: WorkOrder[];
  total: number;
}

const toRows = ({ pages }: InfiniteData<WorkOrderListResponse, number>): WorkOrderRows => {
  const byId = new Map(
    pages.flatMap((page) => page.items).map((row) => [row.workOrderId, row] as const),
  );
  return { items: [...byId.values()], total: pages.at(-1)?.page.total ?? 0 };
};

const nextPageOf = (
  last: WorkOrderListResponse,
  pages: readonly WorkOrderListResponse[],
): number | undefined =>
  last.items.length > 0 && pages.length * LIST_SIZE < last.page.total
    ? pages.length + 1
    : undefined;

export const useWorkOrders = (
  equipmentId: number | null,
  enabled: boolean,
  includeUnplanned: boolean,
  order: ListOrder,
): UseInfiniteQueryResult<WorkOrderRows> => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: workStartKeys.workOrders(equipmentId, includeUnplanned, order),
    enabled,
    placeholderData: keepPreviousData,
    initialPageParam: 1,
    getNextPageParam: nextPageOf,
    select: toRows,
    queryFn: ({ pageParam }) =>
      fetchWorkOrders(client, equipmentId, includeUnplanned, pageParam, order),
  });
};

export const useEmergencyWorkOrders = (order: ListOrder): UseInfiniteQueryResult<WorkOrderRows> => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: workStartKeys.emergencyWorkOrders(order),
    placeholderData: keepPreviousData,
    initialPageParam: 1,
    getNextPageParam: nextPageOf,
    select: toRows,
    queryFn: ({ pageParam, signal }) =>
      runRequest(() =>
        client.GET('/production/work-orders', {
          params: {
            query: {
              workOrderTypeCode: EMERGENCY_WORK_ORDER_TYPE_CODE,
              open: true,
              withProgress: true,
              sort: sortOf(order),
              page: pageParam,
              size: LIST_SIZE,
            },
          },
          signal,
        }),
      ),
  });
};

export interface EquipmentChoice {
  equipmentId: number;
  equipmentCode: string;
  equipmentName: string;
  productionLineId: number | null;
}

export const useEquipmentChoices = (
  plantId: number | null,
  enabled: boolean,
): UseQueryResult<EquipmentChoice[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.equipments(plantId ?? 0),
    enabled: enabled && plantId !== null,
    retry: false,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipments', {
            params: { query: { plantId: plantId ?? 0, statusCode: 'IN_SERVICE', page, size } },
            signal,
          }),
        ),
      );

      return data.items.map((item) => ({
        equipmentId: item.equipmentId,
        equipmentCode: item.equipmentCode,
        equipmentName: localName(item.equipmentName, item.nameVi),
        productionLineId: item.productionLineId ?? null,
      }));
    },
  });
};

export const useOpenSession = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<WorkSession | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.openSession(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('작업지시를 모르면 세션을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/production/work-sessions', {
          params: { query: { workOrderId, open: true, page: 1, size: 2 } },
          signal,
        }),
      );

      return data.items[0] ?? null;
    },
  });
};

export const useSessionWorkers = (
  workSessionId: number | null,
): UseQueryResult<WorkSessionWorker[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.sessionWorkers(workSessionId ?? 0),
    enabled: workSessionId !== null,
    queryFn: ({ signal }) => {
      if (workSessionId === null) throw new Error('세션을 모르면 참여자를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/production/work-sessions/{workSessionId}/workers', {
          params: { path: { workSessionId }, query: { active: true } },
          signal,
        }),
      );
    },
  });
};

export const useUomCodes = (): UseQueryResult<Map<number, string>> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: workStartKeys.uoms(),
    queryFn: async (): Promise<Map<number, string>> => {
      const data = await fetchUomList(queryClient, client);

      return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
    },
  });
};

export const usePendingPqcRequests = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<InspectionRequest[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.pendingPqc(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async ({ signal }): Promise<InspectionRequest[]> => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 검사 의뢰를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/quality/inspection-requests', {
          params: { query: { workOrderId, inspectionTypeCode: PQC_TYPE_CODE, pendingOnly: true } },
          signal,
        }),
      );

      return data.items;
    },
  });
};

const SHIFT_PAGE_SIZE = 50;

export const useShifts = (): UseQueryResult<ReadonlyMap<number, Shift>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.shifts(),
    staleTime: 10 * 60 * 1000,
    retry: false,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/shifts', {
          params: { query: { page: 1, size: SHIFT_PAGE_SIZE } },
          signal,
        }),
      );

      return new Map(data.items.map((shift) => [shift.shiftId, shift]));
    },
  });
};
