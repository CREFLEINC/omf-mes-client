import type { ApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { useIdempotencyKey } from '../../../patterns/idempotency';
import { lotKeys, type Lot } from '../../../patterns/lots';
import { createIdempotencyKey } from '../../../patterns/outbox';
import { runRequest, toApiError } from '../../../patterns/request';
import { pickingKeys } from '../../material-picking/queries';
import { stockInquiryKeys } from '../queries';
import { isOutcomeUnknown } from './hold';
import { lotPlaceKeys, type LotHold } from './queries';

const HOLD_STATUS = 'INSPECTION_PENDING';

const refreshLot = (queryClient: QueryClient, lot: Lot): void => {
  for (const queryKey of [
    lotKeys.scanned(lot.lotNo),
    lotPlaceKeys.all,
    ...stockInquiryKeys.balances,
    pickingKeys.stocks(),
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
};

const readLotVersion = async ({ client, etags }: ApiClient, lotId: number): Promise<number> => {
  const path = `/trace/lots/${String(lotId)}`;

  etags.clear(path);
  await runRequest(() => client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } }));

  const version = etags.ifMatch(path)?.match(/\d+/u)?.[0];

  if (version === undefined) throw new Error('LOT 버전을 받지 못했습니다.');

  return Number(version);
};

export interface HoldInput {
  reasonCode: string;
  remarks: string;
  workerNo: string;
}

export const useHoldLot = (lot: Lot) => {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ input: string; key: string; versionNo: number } | null>(null);

  return useMutation({
    mutationFn: async ({ reasonCode, remarks, workerNo }: HoldInput) => {
      const input = JSON.stringify([reasonCode, remarks, workerNo]);

      if (attempt.current?.input !== input) {
        const versionNo = await readLotVersion(api, lot.lotId);
        attempt.current = { input, key: createIdempotencyKey(), versionNo };
      }

      const { key, versionNo } = attempt.current;

      return runRequest(() =>
        api.client.POST('/quality/lot-holds', {
          params: { header: { 'Idempotency-Key': key } },
          headers: { 'X-Worker-No': workerNo },
          body: {
            lots: [{ lotId: lot.lotId, versionNo }],
            reasonCode,
            targetLotStatusCode: HOLD_STATUS,
            releaseCondition: messages.materialDefect.hold.releaseConditionDefault,
            ...(remarks === '' ? {} : { remarks }),
          },
        }),
      );
    },
    onSuccess: (holds) => {
      queryClient.setQueryData<LotHold[]>(lotPlaceKeys.holds(lot.lotId), holds);
    },
    onError: (error) => {
      if (!isOutcomeUnknown(toApiError(error))) attempt.current = null;
    },
    onSettled: () => {
      refreshLot(queryClient, lot);
    },
  });
};

export const useCancelHold = (lot: Lot) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const idempotencyKey = useIdempotencyKey(lot.lotId);

  return useMutation({
    mutationFn: ({ lotHoldId, workerNo }: { lotHoldId: number; workerNo: string }) =>
      runRequest(() =>
        client.POST('/quality/lot-holds/{lotHoldId}:cancel', {
          params: {
            path: { lotHoldId },
            header: { 'Idempotency-Key': idempotencyKey.current(), 'X-Worker-No': workerNo },
          },
        }),
      ),
    onSuccess: ({ lotHoldId }) => {
      idempotencyKey.reset();
      queryClient.setQueryData<LotHold[]>(lotPlaceKeys.holds(lot.lotId), (holds) =>
        holds?.filter((hold) => hold.lotHoldId !== lotHoldId),
      );
    },
    onError: (error) => {
      if (!isOutcomeUnknown(toApiError(error))) idempotencyKey.reset();
    },
    onSettled: () => {
      refreshLot(queryClient, lot);
    },
  });
};
