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

export const useTerminalCode = (): string | null => {
  const terminal = useThisTerminal(true);
  const token = currentDeviceToken();
  const fromServer = terminal.isError ? undefined : terminal.data?.terminalCode;

  if (fromServer !== undefined && fromServer.trim() !== '') return fromServer;

  return token === null ? null : (readTerminalClaims(token)?.terminalCode ?? null);
};
