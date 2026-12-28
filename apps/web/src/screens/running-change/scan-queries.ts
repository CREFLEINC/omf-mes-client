import type { ApiClient } from '@omf-mes/api-client';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { withinScanTimeout } from '../../patterns/pop-scan-timeout';
import { runRequest } from '../../patterns/request';
import { toScannedPart, type ScanOutcome } from './scan';

type Client = ApiClient['client'];

const lookupScan = async (
  client: Client,
  code: string,
  signal: AbortSignal,
): Promise<ScanOutcome> => {
  const exact = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { lotNo: code } }, signal }),
  );

  if (exact.items.length > 1) return { kind: 'ambiguous', count: exact.items.length };

  const exactLot = exact.items[0];
  if (exactLot !== undefined) return { kind: 'part', code, part: toScannedPart(exactLot) };

  const lots = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { q: code } }, signal }),
  );

  if (lots.items.length > 1) return { kind: 'ambiguous', count: lots.items.length };

  const lot = lots.items[0];

  return lot === undefined
    ? { kind: 'not-found', code }
    : { kind: 'part', code, part: toScannedPart(lot) };
};

export type ScanLookupResult = UseMutationResult<ScanOutcome, Error, string>;

export const useScanLookup = (): ScanLookupResult => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: (code: string) => withinScanTimeout((signal) => lookupScan(client, code, signal)),
  });
};
