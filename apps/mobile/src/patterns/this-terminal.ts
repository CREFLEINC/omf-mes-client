import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { currentDeviceToken } from './device-token';
import { runRequest } from './request';
import { readTerminalClaims, readTerminalIdFromToken } from './token-claims';

export const thisTerminalKey = (terminalId: number | null) =>
  ['terminal-work-counts', 'terminal', terminalId] as const;

export const useThisTerminal = (enabled: boolean) => {
  const { client } = useApiClient();
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);

  return useQuery({
    queryKey: thisTerminalKey(terminalId),
    enabled: enabled && terminalId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', {
          params: { path: { terminalId: terminalId ?? 0 } },
        }),
      ),
  });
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
