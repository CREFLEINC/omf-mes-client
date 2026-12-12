import type { ApiClient } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type {
  InspectionRequest,
  Terminal,
  WorkOrderListResponse,
  WorkSession,
  WorkSessionWorker,
  Worker,
} from './types';
import type { Shift } from './shift';
import { EMERGENCY_WORK_ORDER_TYPE_CODE } from './work-order-type';
import type { ListOrder } from '../../patterns/pop-list-order';
import { localName } from '../../patterns/master-name';

type Client = ApiClient['client'];

const ALL_KEY = ['work-start'] as const;

export const LIST_SIZE = 20;

const sortOf = (order: ListOrder) =>
  order === 'newest' ? ('plannedStartAt,desc' as const) : ('plannedStartAt,asc' as const);

export const workStartKeys = {
  all: ALL_KEY,
  terminal: (terminalId: number) => [...ALL_KEY, 'terminal', terminalId] as const,
  workOrders: (
    equipmentId: number | null,
    includeUnplanned: boolean,
    page: number,
    size: number = LIST_SIZE,
    order: ListOrder = 'oldest',
  ) => [...ALL_KEY, 'work-orders', equipmentId, includeUnplanned, page, size, order] as const,
  emergencyWorkOrders: (page: number, size: number = LIST_SIZE, order: ListOrder = 'oldest') =>
    [...ALL_KEY, 'emergency-work-orders', page, size, order] as const,
  equipments: (plantId: number) => [...ALL_KEY, 'equipments', plantId] as const,
  openSession: (workOrderId: number) => [...ALL_KEY, 'open-session', workOrderId] as const,
  worker: (workerNo: string) => [...ALL_KEY, 'worker', workerNo] as const,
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
    queryFn: () => {
      if (terminalId === null) throw new Error('단말을 모르면 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', { params: { path: { terminalId } } }),
      );
    },
  });
};

const fetchWorkOrders = (
  client: Client,
  equipmentId: number | null,
  includeUnplanned: boolean,
  page: number,
  size: number,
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
          size,
        },
      },
    }),
  );

export const useWorkOrders = (
  equipmentId: number | null,
  enabled: boolean,
  page = 1,
  includeUnplanned = equipmentId !== null,
  size = LIST_SIZE,
  order: ListOrder = 'oldest',
): UseQueryResult<WorkOrderListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.workOrders(equipmentId, includeUnplanned, page, size, order),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: () => fetchWorkOrders(client, equipmentId, includeUnplanned, page, size, order),
  });
};

export const useEmergencyWorkOrders = (
  page = 1,
  size = LIST_SIZE,
  order: ListOrder = 'oldest',
): UseQueryResult<WorkOrderListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.emergencyWorkOrders(page, size, order),
    placeholderData: keepPreviousData,
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/work-orders', {
          params: {
            query: {
              workOrderTypeCode: EMERGENCY_WORK_ORDER_TYPE_CODE,
              open: true,
              withProgress: true,
              sort: sortOf(order),
              page,
              size,
            },
          },
        }),
      ),
  });
};

export interface EquipmentChoice {
  equipmentId: number;
  equipmentCode: string;
  equipmentName: string;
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
    queryFn: async () => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipments', {
            params: { query: { plantId: plantId ?? 0, statusCode: 'IN_SERVICE', page, size } },
          }),
        ),
      );

      return data.items.map((item) => ({
        equipmentId: item.equipmentId,
        equipmentCode: item.equipmentCode,
        equipmentName: localName(item.equipmentName, item.nameVi),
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
    queryFn: async () => {
      if (workOrderId === null) throw new Error('작업지시를 모르면 세션을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/production/work-sessions', {
          params: { query: { workOrderId, open: true, page: 1, size: 2 } },
        }),
      );

      return data.items[0] ?? null;
    },
  });
};

export const fetchWorkersByNo = async (client: Client, workerNo: string): Promise<Worker[]> => {
  const data = await runRequest(() =>
    client.GET('/mdm/workers', {
      params: { query: { workerNo: workerNo.trim(), includeInactive: true, page: 1, size: 2 } },
    }),
  );

  return data.items;
};

export const useSessionWorkers = (
  workSessionId: number | null,
): UseQueryResult<WorkSessionWorker[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.sessionWorkers(workSessionId ?? 0),
    enabled: workSessionId !== null,
    queryFn: () => {
      if (workSessionId === null) throw new Error('세션을 모르면 참여자를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/production/work-sessions/{workSessionId}/workers', {
          params: { path: { workSessionId }, query: { active: true } },
        }),
      );
    },
  });
};

export const useWorkerLookup = (workerNo: string | null): UseQueryResult<Worker[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.worker(workerNo ?? ''),
    enabled: workerNo !== null,
    queryFn: () => {
      if (workerNo === null) throw new Error('사번 없이 조회하지 않습니다.');

      return fetchWorkersByNo(client, workerNo);
    },
  });
};

export const useUomCodes = (): UseQueryResult<Map<number, string>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workStartKeys.uoms(),
    queryFn: async (): Promise<Map<number, string>> => {
      const data = await runRequest(() =>
        client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } }),
      );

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
    queryFn: async (): Promise<InspectionRequest[]> => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 검사 의뢰를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/quality/inspection-requests', {
          params: { query: { workOrderId, inspectionTypeCode: PQC_TYPE_CODE, pendingOnly: true } },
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
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/shifts', {
          params: { query: { page: 1, size: SHIFT_PAGE_SIZE } },
        }),
      );

      return new Map(data.items.map((shift) => [shift.shiftId, shift]));
    },
  });
};
