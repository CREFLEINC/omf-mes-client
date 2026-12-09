import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { usePopIdentity } from './pop-identity';
import { runRequest } from './request';

export type PopWarehouse = components['schemas']['Warehouse'];

export const popTerminalWarehouseKeys = {
  list: ['pop-terminal-warehouse', 'list'] as const,
};

/**
 * 이 단말 공장의 사용 중 창고(서버가 단말 공장으로 거른다). 머리 줄 창고 칩과 설정 › 단말이 함께 쓴다.
 * 사번 없이도 읽힌다(단말 읽기 범위 `GET /mdm/warehouses`).
 */
export const usePopWarehouses = (enabled = true): UseQueryResult<PopWarehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popTerminalWarehouseKeys.list,
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { includeInactive: false } } }),
      );

      return data.items;
    },
  });
};

export type TerminalWarehouseView =
  | { kind: 'unknown' }
  /** 창고를 쓰지 않는 단말 — 공정이나 설비가 지정된 생산 단말이다. 머리 줄에 아무것도 그리지 않는다. */
  | { kind: 'unused' }
  | { kind: 'unset' }
  | { kind: 'set'; warehouseId: number; code: string | null; name: string | null };

/**
 * 머리 줄에 보일 이 단말의 소속 창고(사용자 지시 2026-12-04) — 「창고 이름 (코드)」.
 *
 * ⛔ 단말 확인 전(`terminalId` 없음)에는 「미지정」이라 단정하지 않는다(G-9) — 칩을 그리지 않는다.
 * ⚠ 목록을 아직 못 받았으면 번호만 안다 — 칩은 목록이 온 뒤 이름을 채운다.
 * ⚠ 「미지정」은 창고가 있어야 할 단말(공정도 설비도 없는 창고 단말)에만 말한다 — 생산 단말에는 창고가 없는
 *    것이 정상인데, 머리 줄에 늘 「창고 미지정」이 보여 경고처럼 읽혔다(작업자 관점 점검 2026-12-09).
 *    공정 목록을 받기 전에는 어느 쪽인지 모른다 — 그때도 단정하지 않는다.
 */
export const useTerminalWarehouse = (): TerminalWarehouseView => {
  const { terminalId, warehouseId = null, processes, equipment } = usePopIdentity();
  const warehouses = usePopWarehouses(terminalId !== null && warehouseId !== null);

  if (terminalId === null) return { kind: 'unknown' };

  if (warehouseId === null) {
    if (processes === null) return { kind: 'unknown' };

    return processes.length > 0 || equipment !== null ? { kind: 'unused' } : { kind: 'unset' };
  }

  const found = warehouses.data?.find((warehouse) => warehouse.warehouseId === warehouseId);

  return {
    kind: 'set',
    warehouseId,
    code: found?.warehouseCode ?? null,
    name: found?.warehouseName ?? null,
  };
};
