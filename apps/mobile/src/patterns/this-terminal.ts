import { managedWarehousesOf, type components, type ManagedWarehouse } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { currentDeviceToken } from './device-token';
import { runRequest } from './request';
import { readTerminalClaims, readTerminalIdFromToken } from './token-claims';
import { useWorkWarehouseId } from './work-warehouse';

export const thisTerminalKey = (terminalId: number | null) =>
  ['terminal-work-counts', 'terminal', terminalId] as const;

type Terminal = components['schemas']['Terminal'];

const useTerminalRow = <T>(enabled: boolean, select: (terminal: Terminal) => T) => {
  const { client } = useApiClient();
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);

  return useQuery({
    queryKey: thisTerminalKey(terminalId),
    select,
    enabled: enabled && terminalId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', {
          params: { path: { terminalId: terminalId ?? 0 } },
          signal,
        }),
      ),
  });
};

export const useThisTerminal = (enabled: boolean) => {
  const chosenId = useWorkWarehouseId();

  return useTerminalRow(enabled, (terminal) => {
    const chosen = managedWarehousesOf(terminal).find((each) => each.warehouseId === chosenId);

    return chosen === undefined
      ? terminal
      : { ...terminal, warehouseId: chosen.warehouseId, warehouseName: chosen.warehouseName };
  });
};

const NO_WAREHOUSES: ManagedWarehouse[] = [];

export const useTerminalWarehouses = (): {
  isLoaded: boolean;
  managed: ManagedWarehouse[];
  defaultId: number | null;
} => {
  const { data } = useTerminalRow(true, (terminal) => ({
    managed: managedWarehousesOf(terminal),
    defaultId: terminal.warehouseId ?? null,
  }));

  return {
    isLoaded: data !== undefined,
    managed: data?.managed ?? NO_WAREHOUSES,
    defaultId: data?.defaultId ?? null,
  };
};

export const useTerminalWarehouseId = (): number | null | undefined => {
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);
  const terminal = useThisTerminal(terminalId !== null);

  if (terminalId === null || terminal.isError) return null;
  if (terminal.data === undefined) return undefined;

  return terminal.data.warehouseId ?? null;
};

/**
 * 이 단말이 맡은 창고 — 지정 창고가 없으면 `'plant'`(공장 전체 담당). 다른 조회(적치 대기 · 출하)와 같은 규칙이다(#2600).
 * 토큰이 없거나 단말을 못 읽으면 `null`, 읽는 중이면 `undefined` — 둘 다 공장 전체로 넓히지 않는다.
 */
export const useTerminalWarehouseScope = (): number | 'plant' | null | undefined => {
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);
  const terminal = useThisTerminal(terminalId !== null);

  if (terminalId === null || terminal.isError) return null;
  if (terminal.data === undefined) return undefined;

  return terminal.data.warehouseId ?? 'plant';
};

export const useTerminalCode = (): string | null => {
  const terminal = useThisTerminal(true);
  const token = currentDeviceToken();
  const fromServer = terminal.isError ? undefined : terminal.data?.terminalCode;

  if (fromServer !== undefined && fromServer.trim() !== '') return fromServer;

  return token === null ? null : (readTerminalClaims(token)?.terminalCode ?? null);
};
