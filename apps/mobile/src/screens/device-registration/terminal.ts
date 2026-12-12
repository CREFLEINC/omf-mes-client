import type { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ReturnType<typeof useApiClient>['client'];

export const MOBILE_TERMINAL_TYPE = 'MOBILE';

export interface RegisteredTerminal {
  terminalId: number;
  terminalCode: string | null;
  plantId: number;
}

export interface VerifiedTerminal {
  terminalId: number;
  terminalTypeCode: string;
}

export const verifyTerminalToken = (
  client: Client,
  terminalId: number,
  token: string,
): Promise<VerifiedTerminal> =>
  runRequest(() =>
    client.GET('/mdm/terminals/{terminalId}', {
      params: { path: { terminalId } },
      headers: { Authorization: `Bearer ${token}` },
    }),
  ).then((data) => ({ terminalId: data.terminalId, terminalTypeCode: data.terminalTypeCode }));
