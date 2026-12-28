import type { ApiClient } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ApiClient['client'];

export type GateVerdict = 'allowed' | 'denied' | 'unavailable' | 'unidentified' | 'checking';

export interface TerminalGate {
  verdict: GateVerdict;
  retry: () => void;
}

export const downtimeGatingKeys = {
  processes: (terminalId: number, processId: number) =>
    ['downtime-register', 'terminal-processes', terminalId, processId] as const,
};

const fetchCanInputResult = async (
  client: Client,
  terminalId: number,
  processId: number,
  signal?: AbortSignal,
): Promise<boolean> => {
  const data = await runRequest(() =>
    client.GET('/mdm/terminals/{terminalId}/processes', {
      params: { path: { terminalId } },
      signal,
    }),
  );

  const row = data.items.find((item) => item.processId === processId);

  return row?.canInputResult ?? false;
};

export const useTerminalGate = (
  terminalId: number | null,
  processId: number | null,
): TerminalGate => {
  const { client } = useApiClient();

  const identified = terminalId !== null && processId !== null;

  const query = useQuery({
    queryKey: downtimeGatingKeys.processes(terminalId ?? 0, processId ?? 0),
    enabled: identified,
    queryFn: ({ signal }) => {
      if (terminalId === null || processId === null) {
        throw new Error('단말·공정을 모르면 게이팅을 조회하지 않습니다.');
      }

      return fetchCanInputResult(client, terminalId, processId, signal);
    },
  });

  const verdict = ((): GateVerdict => {
    if (!identified) return 'unidentified';
    if (query.isError) return 'unavailable';
    if (query.isPending) return 'checking';

    return query.data === true ? 'allowed' : 'denied';
  })();

  return {
    verdict,
    retry: () => {
      void query.refetch();
    },
  };
};
