import { useQuery, type QueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { playErrorTone } from '../../patterns/error-tone';
import type { Location } from '../../patterns/locations';
import { runRequest } from '../../patterns/request';
import { signal } from '../../patterns/scan-feedback';
import { forgetLotPlace, type LotQuery } from './lot-place/use-lot-place';
import { stockInquiryKeys, type Balance } from './queries';

type Client = ReturnType<typeof useApiClient>['client'];

export type OpenedItem = Pick<Balance, 'itemId' | 'itemCode' | 'itemName' | 'onHandQty' | 'uomId'>;

export interface CodeQuery extends LotQuery {
  typed: boolean;
}

export type FoundCode =
  { kind: 'location'; location: Location } | { kind: 'item'; item: OpenedItem } | { kind: 'other' };

const codeKey = ['stock-inquiry-code'] as const;

const findItem = async (
  client: Client,
  code: string,
  signal?: AbortSignal,
): Promise<OpenedItem | null> => {
  const data = await runRequest(() =>
    client.GET('/mdm/items', { params: { query: { q: code, size: 200 } }, signal }),
  );
  const item = data.items.find((each) => each.itemCode.toUpperCase() === code.toUpperCase());

  return item === undefined
    ? null
    : {
        itemId: item.itemId,
        itemCode: item.itemCode,
        itemName: item.itemName,
        onHandQty: 0,
        uomId: item.baseUomId,
      };
};

const findCode = async (
  client: Client,
  code: string,
  typed: boolean,
  signal?: AbortSignal,
): Promise<FoundCode> => {
  const locations = await runRequest(() =>
    client.GET('/mdm/locations', { params: { query: { locationCode: code } }, signal }),
  );
  const location = locations.items.find((each) => each.locationCode === code);

  if (location !== undefined) return { kind: 'location', location };

  const item = typed ? await findItem(client, code, signal) : null;

  return item === null ? { kind: 'other' } : { kind: 'item', item };
};

export const forgetCode = (queryClient: QueryClient, code: string): void => {
  void queryClient.invalidateQueries({ queryKey: codeKey });
  void queryClient.invalidateQueries({ queryKey: stockInquiryKeys.locations });
  forgetLotPlace(queryClient, code);
};

export const useCodeLookup = (query: CodeQuery | null): UseQueryResult<FoundCode> => {
  const { client } = useApiClient();
  const code = query?.code ?? null;
  const typed = query?.typed ?? false;
  const seq = query?.seq ?? 0;
  const result = useQuery({
    queryKey: [...codeKey, code, typed],
    enabled: code !== null,
    queryFn: ({ signal }) => {
      if (code === null) {
        throw new Error('스캔하기 전에는 조회하지 않습니다.');
      }

      return findCode(client, code, typed, signal);
    },
  });

  const signaledSeq = useRef(0);
  const failed = result.isError;
  const kind = result.data?.kind;

  useEffect(() => {
    if (code === null || signaledSeq.current === seq) return;

    if (failed) {
      signaledSeq.current = seq;
      playErrorTone();
    } else if (kind === 'location' || kind === 'item') {
      signaledSeq.current = seq;
      signal('confirm');
    }
  }, [code, failed, kind, seq]);

  return result;
};
