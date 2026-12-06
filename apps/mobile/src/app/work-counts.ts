import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../patterns/api-context';
import { currentDeviceToken } from '../patterns/device-token';
import { runRequest } from '../patterns/request';
import { readTerminalClaims, readTerminalIdFromToken } from '../patterns/token-claims';
import { useWorkerSession } from '../patterns/worker-session';
import type { HomeScreen } from './home-menu';

type TerminalWarehouseForward = Pick<
  components['schemas']['Terminal'],
  'warehouseId' | 'warehouseName'
>;
type TerminalWorkCounts = components['schemas']['TerminalWorkCounts'];

/** 홈에 머무는 동안 다시 세는 간격(FR-015, SC-002 — 열려 있으면 60초 안). */
export const WORK_COUNT_INTERVAL_MS = 60_000;

export const workCountKeys = {
  counts: ['terminal-work-counts'] as const,
  terminal: (terminalId: number | null) =>
    ['terminal-work-counts', 'terminal', terminalId] as const,
  warehouses: ['terminal-work-counts', 'warehouses'] as const,
};

/**
 * 이 단말의 남은 작업 수(피처 002, `/app/terminal-work-counts`).
 *
 * - 사번을 넣기 전에는 부르지 않는다(US3-7) — 홈 자체가 사번 뒤에만 서지만, 조회도 같은 조건을 건다.
 * - 홈에 들어올 때마다 다시 받고(`refetchOnMount: 'always'`) 머무는 동안 60초마다(US3-4).
 * - **실패하면 `undefined`** — 배지를 그리지 않고 오류 문구도 띄우지 않는다(FR-018). 앞서 받은 수가
 *   남아 있어도 실패한 동안은 낡은 수를 보이지 않는다.
 */
export const useWorkCounts = (): TerminalWorkCounts | undefined => {
  const { client } = useApiClient();
  const { worker } = useWorkerSession();
  const query = useQuery({
    queryKey: workCountKeys.counts,
    enabled: worker !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: WORK_COUNT_INTERVAL_MS,
    queryFn: () => runRequest(() => client.GET('/app/terminal-work-counts')),
  });

  return query.isError ? undefined : query.data;
};

/** 이 단말의 창고 — 이름 · 코드 · 유형. 코드 · 유형은 창고 마스터를 읽기 전에는 비어 있다. */
export interface TerminalWarehouse {
  name: string;
  code?: string;
  typeCode?: string;
}

/**
 * 이 단말의 창고, 창고가 없으면 `null`(공장 전체). 모르면 `undefined`.
 *
 * 단말 응답은 창고 번호와 이름만 싣는다 — 코드(홈의 기준 줄, 사용자 지시 2026-12-02)와 유형(생산창고 출고 메뉴를 자재
 * 창고 단말에서 감춤)은 창고 목록에서 읽는다. 병합 전 서버는 단말 응답에 창고 칸을 싣지 않는다 — 그때는 창고 지정이
 * 없는 것이라 공장 전체다.
 */
/** 이 단말의 상세(`GET /mdm/terminals/{id}`) — 홈 창고 줄과 설정 단말 코드가 같은 조회를 나눠 쓴다. */
const useThisTerminal = (enabled: boolean) => {
  const { client } = useApiClient();
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);

  return useQuery({
    queryKey: workCountKeys.terminal(terminalId),
    enabled: enabled && terminalId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', {
          params: { path: { terminalId: terminalId ?? 0 } },
        }),
      ),
  });
};

/**
 * 이 기기가 등록된 단말 코드(설정 「기기」 · omf-all-around#439). 단말 상세가 오기 전이거나 못 받으면 등록 코드에 실려 온
 * 코드로 대신하고, 그것도 없으면 `null`.
 */
export const useTerminalCode = (): string | null => {
  const terminal = useThisTerminal(true);
  const token = currentDeviceToken();
  const fromServer = terminal.isError ? undefined : terminal.data?.terminalCode;

  if (fromServer !== undefined && fromServer.trim() !== '') return fromServer;

  return token === null ? null : (readTerminalClaims(token)?.terminalCode ?? null);
};

export const useTerminalWarehouse = (enabled = true): TerminalWarehouse | null | undefined => {
  const { client } = useApiClient();
  const terminal = useThisTerminal(enabled);
  const forward = terminal.isError
    ? undefined
    : (terminal.data as TerminalWarehouseForward | undefined);
  const warehouseId = forward?.warehouseId ?? null;
  /*
   * 창고 상세(`GET /mdm/warehouses/{id}`)는 기기 토큰에 열려 있지 않다(서버 terminal-read-policy) — 목록에서 찾는다.
   * 목록은 단말 공장의 창고만 준다.
   */
  const warehouses = useQuery({
    queryKey: workCountKeys.warehouses,
    enabled: enabled && warehouseId !== null,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: 200 } } }),
      );

      return data.items;
    },
  });

  if (forward === undefined) return undefined;
  const name = forward.warehouseName;
  if (name === undefined || name === null || name.trim() === '') return null;

  const detail = warehouses.isError
    ? undefined
    : warehouses.data?.find((each) => each.warehouseId === warehouseId);

  return detail === undefined
    ? { name }
    : { name, code: detail.warehouseCode, typeCode: detail.warehouseTypeCode };
};

/** 한 작업 화면의 남은 수. 셀 수 없는 화면이거나 수를 모르면 `undefined`. */
export const countOf = (
  screen: HomeScreen,
  counts: TerminalWorkCounts | undefined,
): number | undefined =>
  screen.countKey === undefined || counts === undefined ? undefined : counts[screen.countKey];

/** 업무 하나의 남은 수 합. 셀 수 있는 화면이 없거나 수를 모르면 `undefined`. */
export const sumOf = (
  screens: readonly HomeScreen[],
  counts: TerminalWorkCounts | undefined,
): number | undefined => {
  const known = screens
    .map((screen) => countOf(screen, counts))
    .filter((count): count is number => count !== undefined);

  return known.length === 0 ? undefined : known.reduce((total, count) => total + count, 0);
};
