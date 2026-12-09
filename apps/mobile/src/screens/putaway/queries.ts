import type { InboundLotDetail } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { currentDeviceToken } from '../../patterns/device-token';
import { readTerminalIdFromToken } from '../../patterns/token-claims';
import { findLot } from '../../patterns/lots';
import { runRequest } from '../../patterns/request';
import type { LocationCheck, PendingLot, PendingLotLookup, WarehouseFacts } from './direct';
import type { PutawayTask } from './putaway';

/** 아직 적치하지 않은 지시만. 끝낸 것이 목록에 남으면 같은 자리를 두 번 다녀온다. */
const PENDING = 'PENDING';

export const putawayKeys = {
  tasks: (workerId: number | null) => ['putaway-tasks', workerId] as const,
  task: (putawayTaskId: number | null) => ['putaway-task', putawayTaskId] as const,
  lotNo: (lotId: number | null) => ['putaway-lot-no', lotId] as const,
  /** 피처 009 — 적치 대기 LOT(지시 없음). */
  pendingLots: (workerId: number | null) => ['putaway-pending-lots', workerId] as const,
  /** 적치 대기 표의 진척을 읽는 입하 LOT 상세. 적치한 뒤 통째로 다시 읽는다. */
  inboundLots: ['putaway-inbound-lot'] as const,
  inboundLot: (inboundLotId: number) => ['putaway-inbound-lot', inboundLotId] as const,
};

/** 이 PDA 에 지정된 창고 — 없으면 null(공장 전체 단말), 모르면 undefined. */
export interface TerminalWarehouse {
  warehouseId: number;
  warehouseName: string;
}

/**
 * 이 PDA 에 지정된 창고(사용자 지시 2026-11-23) — 품목의 지정 위치가 없으면 지정 위치 표에 이 창고만 보인다. 단말 응답의
 * 창고 칸이 비면 창고 지정이 없는 단말이다.
 */
export const useTerminalWarehouse = (): TerminalWarehouse | null | undefined => {
  const { client } = useApiClient();
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);
  const query = useQuery({
    queryKey: ['putaway-terminal', terminalId] as const,
    enabled: terminalId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', {
          params: { path: { terminalId: terminalId ?? 0 } },
        }),
      ),
  });

  if (query.data === undefined || query.isError) return undefined;
  const { warehouseId, warehouseName } = query.data;

  return warehouseId === undefined || warehouseId === null || !warehouseName
    ? null
    : { warehouseId, warehouseName };
};

/**
 * 창고 마스터 — 지정 위치 표의 창고코드 칸과, 품목 유형에 맞는 창고만 보이는 거르기(사용자 지시 2026-11-23). 지정
 * 위치(`:lookup` 의 `designated`)는 창고 번호와 이름만 싣는다. 못 읽으면 undefined — 표는 그대로 서고 거르지 않는다.
 */
export const useWarehouseFacts = (): ((warehouseId: number) => WarehouseFacts | undefined) => {
  const { client } = useApiClient();
  const warehouses = useQuery({
    queryKey: ['putaway-warehouses'] as const,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: 200 } } }),
      );

      return new Map(
        data.items.map((warehouse) => [
          warehouse.warehouseId,
          {
            code: warehouse.warehouseCode,
            typeCode: warehouse.warehouseTypeCode,
            isDefect: warehouse.isDefect,
          } satisfies WarehouseFacts,
        ]),
      );
    },
  });

  return (warehouseId) => warehouses.data?.get(warehouseId);
};

/**
 * 적치 대기 표 줄마다 입하 LOT 상세 — 적치 완료 / 자재 관리 LOT 진척을 센다(사용자 지시 2026-11-23). 적치 대기 목록은
 * 아직 적치하지 않은 LOT 만 싣기 때문에 이미 적치한 수는 입하 LOT 에서 읽는다.
 */
export const useInboundLotDetails = (
  ids: readonly number[],
): ((inboundLotId: number) => InboundLotDetail | undefined) => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: ids.map((inboundLotId) => ({
      queryKey: putawayKeys.inboundLot(inboundLotId),
      queryFn: () =>
        runRequest(() =>
          client.GET('/logistics/inbound-lots/{inboundLotId}', {
            params: { path: { inboundLotId } },
          }),
        ),
    })),
  });

  return (inboundLotId) => results[ids.indexOf(inboundLotId)]?.data;
};

/**
 * 단말 공장의 대기 중인 적치 지시.
 *
 * 담당자로 거르지 않는다 - 적치에는 담당자가 없고 누구나 대기 지시를 처리한다(omf-all-around#26 ·
 * 사용자 결정 2026-09-19). 실제 지시가 모두 담당자 없이 만들어져 담당자로 거르면 목록이 늘 빈다.
 * 공장 범위는 서버가 단말로 좁힌다. 사번은 조회 조건이 아니라 「사번을 확인한 뒤에 목록을 보인다」는
 * 화면 흐름의 문으로만 쓴다 - 캐시 키에 남겨 두어 등록 뒤 무효화(`screen.tsx`)와 어긋나지 않게 한다.
 */
export const usePutawayTasks = (workerId: number | null): UseQueryResult<PutawayTask[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: putawayKeys.tasks(workerId),
    enabled: workerId !== null,
    queryFn: async () => {
      if (workerId === null) {
        throw new Error('작업자를 확인하기 전에는 지시를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/putaway-tasks', {
          params: { query: { statusCode: PENDING, size: 100 } },
        }),
      );

      return data.items;
    },
  });
};

/**
 * 지시 한 건을 서버에서 다시 읽는다.
 *
 * 앞 화면이 라우터 상태로 넘긴 것은 굳은 스냅숏이다. 등록을 마친 뒤 같은 상태로 다시 들어오면
 * 실제 적치 위치가 여전히 비어 있어, 그것만 보고는 이미 끝난 지시를 또 적을 수 있다.
 */
export const usePutawayTask = (putawayTaskId: number | null): UseQueryResult<PutawayTask> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: putawayKeys.task(putawayTaskId),
    enabled: putawayTaskId !== null,
    queryFn: async () => {
      if (putawayTaskId === null) {
        throw new Error('지시를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/logistics/putaway-tasks/{putawayTaskId}', {
          params: { path: { putawayTaskId } },
        }),
      );
    },
  });
};

/** 지시가 가리키는 LOT 의 사람이 읽는 번호. 스캔한 라벨을 이 값과 맞춘다. */
export const useTaskLotNo = (lotId: number | null): UseQueryResult<string> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: putawayKeys.lotNo(lotId),
    enabled: lotId !== null,
    queryFn: async () => {
      if (lotId === null) {
        throw new Error('지시를 고르기 전에는 LOT 을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } }),
      );

      return data.lot.lotNo;
    },
  });
};

/**
 * 목록에서 스캔한 LOT 의 대기 지시(omf-all-around#272).
 *
 * `lotNo` 가 없으면 LOT 이 아니거나 등록되지 않은 라벨이다. 있으면 그 LOT 의 대기 지시를 서버에 따로
 * 묻는다 - 목록은 앞 100건만 받아 와, 목록에서 거르면 밀린 지시를 「없음」으로 잘못 말한다.
 */
export interface LotTasks {
  lotNo: string | null;
  tasks: PutawayTask[];
}

export const useFindTasksByLot = (): ((code: string) => Promise<LotTasks>) => {
  const { client } = useApiClient();

  return useCallback(
    async (code: string) => {
      const lot = await findLot(client, code);
      if (lot === null) {
        return { lotNo: null, tasks: [] };
      }

      const data = await runRequest(() =>
        client.GET('/logistics/putaway-tasks', {
          params: { query: { statusCode: PENDING, lotId: lot.lotId, size: 100 } },
        }),
      );

      return { lotNo: lot.lotNo, tasks: data.items };
    },
    [client],
  );
};

/** 적치 대기 LOT 목록과 그 전체 수(홈 배지에 더하는 수와 같다). */
export interface PendingLots {
  items: PendingLot[];
  total: number;
}

/** 서버가 받는 한 쪽의 최대. 넘으면 다음 쪽을 이어 받는다. */
const PENDING_PAGE_SIZE = 100;

/**
 * 단말 공장의 적치 대기 LOT(피처 009, contracts §1). 공장은 서버가 단말로 고정한다. 지시 목록과 같은 문 -
 * 사번이 풀린 뒤에 묻는다.
 */
export const usePendingLots = (workerId: number | null): UseQueryResult<PendingLots> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: putawayKeys.pendingLots(workerId),
    enabled: workerId !== null,
    queryFn: async () => {
      if (workerId === null) {
        throw new Error('작업자를 확인하기 전에는 적치 대기 LOT 을 조회하지 않습니다.');
      }

      /*
       * 끝 쪽까지 받는다. 한 쪽만 받으면 100건 뒤의 LOT 은 목록에 없는데 건수는 전체로 적혀, 화면의 수와 줄 수가
       * 어긋났다(PDA 사용성 점검 3-8).
       */
      const items: PendingLot[] = [];

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/logistics/putaway-pending-lots', {
            params: { query: { page, size: PENDING_PAGE_SIZE } },
          }),
        );

        items.push(...data.items);

        /* 빈 쪽도 끝으로 본다. 전체 건수만 믿으면 그 값이 틀렸을 때 영원히 돈다. */
        if (data.items.length === 0 || items.length >= data.page.total) {
          return { items, total: data.page.total };
        }
      }
    },
  });
};

/**
 * 스캔한 라벨 값으로 LOT 하나를 확인한다(contracts §2). 적치 대기가 아니어도 이유를 돌려준다 — 지시가 있으면
 * (`HAS_TASK`) 지금 지시 경로로 연다.
 */
export const useLookupPendingLot = (): ((lotNo: string) => Promise<PendingLotLookup>) => {
  const { client } = useApiClient();

  return useCallback(
    (lotNo: string) =>
      runRequest(() =>
        client.GET('/logistics/putaway-pending-lots:lookup', { params: { query: { lotNo } } }),
      ),
    [client],
  );
};

/**
 * 스캔한 위치 코드로 판정을 받는다(contracts §3). 위치 코드는 전체 유일이라 창고를 먼저 고르지 않는다.
 * LOT 이 그 사이 적치 대기가 아니게 됐으면 409(이유 코드)로 던진다.
 */
export const useCheckLocation = (): ((
  lotId: number,
  locationCode: string,
) => Promise<LocationCheck>) => {
  const { client } = useApiClient();

  return useCallback(
    (lotId: number, locationCode: string) =>
      runRequest(() =>
        client.GET('/logistics/putaway-pending-lots/{lotId}/location-check', {
          params: { path: { lotId }, query: { locationCode } },
        }),
      ),
    [client],
  );
};
