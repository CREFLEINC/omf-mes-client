import { createIdempotencyKey } from '@omf-mes/api-client';
import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { isRejected } from '../../patterns/outbox-policy';
import { popWorkWarehouse } from '../../patterns/pop-work-warehouse';
import { toReceiveBody, type MaterialReturnReceive, type ReturnLine } from './lines';
import {
  enqueueMaterialReturn,
  postMaterialReturn,
  type MaterialReturn,
  type MaterialReturnOutboxEntry,
} from './outbox';

export type ReceiveOutcome = { kind: 'received'; result: MaterialReturn } | { kind: 'queued' };

export interface ReceiveInput {
  lines: readonly ReturnLine[];
  workerNo: string;
}

const targetOf = (lines: readonly ReturnLine[]): string =>
  JSON.stringify(
    lines.map((line) => [line.lotId, line.qtyText.trim(), line.pickedWorkOrderId] as const),
  );

export const useReceiveMaterialReturn = () => {
  const { client } = useApiClient();
  const attempt = useRef<{ target: string; key: string; body: MaterialReturnReceive } | null>(null);

  const entryFor = (input: ReceiveInput): MaterialReturnOutboxEntry => {
    const target = targetOf(input.lines);
    if (attempt.current === null || attempt.current.target !== target) {
      attempt.current = {
        target,
        key: createIdempotencyKey(),
        body: toReceiveBody(input.lines, new Date()),
      };
    }

    const warehouseId = popWorkWarehouse.forNewWork();

    return {
      idempotencyKey: attempt.current.key,
      workerNo: input.workerNo,
      ...(warehouseId === null ? {} : { warehouseId }),
      body: attempt.current.body,
    };
  };

  return useMutation({
    mutationFn: async (input: ReceiveInput): Promise<ReceiveOutcome> => {
      const entry = entryFor(input);

      if (!globalThis.navigator.onLine) {
        enqueueMaterialReturn(entry);
        attempt.current = null;
        return { kind: 'queued' };
      }

      try {
        const result = await postMaterialReturn(client, entry);
        attempt.current = null;
        return { kind: 'received', result };
      } catch (error) {
        if (isRejected(error)) throw error;
        enqueueMaterialReturn(entry);
        attempt.current = null;
        return { kind: 'queued' };
      }
    },
  });
};
