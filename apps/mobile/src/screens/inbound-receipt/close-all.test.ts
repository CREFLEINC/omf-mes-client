import type { InboundLot } from '@omf-mes/api-client';
import { NETWORK_ERROR } from '@omf-mes/api-client';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import { closeEach, retryableOf } from './close-all';

const lot = (inboundLotId: number, over: Partial<InboundLot> = {}): InboundLot =>
  ({ inboundLotId, statusCode: 'RECEIVING', versionNo: 3, ...over }) as InboundLot;

const targets = [lot(1), lot(2), lot(3)];
const closed = (each: InboundLot): InboundLot => ({ ...each, statusCode: 'RECEIVED' });

const failOn =
  (inboundLotId: number, cause: unknown) =>
  async (each: InboundLot): Promise<InboundLot> => {
    if (each.inboundLotId === inboundLotId) throw cause;

    return closed(each);
  };

const conflict = new ApiRequestError({ kind: 'conflict', status: 409, cause: 'user', message: '' });

describe('입하 전체 마감', () => {
  it('품목마다 몇 번째를 마감하는지 알린다', async () => {
    const onProgress = vi.fn();
    const outcome = await closeEach({
      targets,
      close: async (each) => closed(each),
      reread: async (each) => each,
      onProgress,
    });

    expect(outcome.failures).toEqual([]);
    expect(outcome.closed.map((each) => each.inboundLotId)).toEqual([1, 2, 3]);
    expect(onProgress.mock.calls.map(([each]) => [each.done, each.total])).toEqual([
      [0, 3],
      [1, 3],
      [2, 3],
    ]);
  });

  it('한 품목이 실패해도 나머지는 마감한다', async () => {
    const outcome = await closeEach({
      targets,
      close: failOn(2, new ApiRequestError({ kind: 'http', status: 500 })),
      reread: async (each) => each,
      onProgress: () => undefined,
    });

    expect(outcome.closed.map((each) => each.inboundLotId)).toEqual([1, 3]);
    expect(outcome.failures).toEqual([{ lot: targets[1], reason: 'failed' }]);
  });

  it('연결이 끊기면 멈추고 남은 품목을 모두 실패로 남긴다', async () => {
    const close = vi.fn(failOn(2, new ApiRequestError(NETWORK_ERROR)));
    const outcome = await closeEach({
      targets,
      close,
      reread: async (each) => each,
      onProgress: () => undefined,
    });

    expect(close).toHaveBeenCalledTimes(2);
    expect(outcome.failures.map(({ lot: each, reason }) => [each.inboundLotId, reason])).toEqual([
      [2, 'network'],
      [3, 'network'],
    ]);
  });

  it('다른 기기에서 바뀐 품목은 다시 읽어, 이미 마감됐으면 다시 시도에서 뺀다', async () => {
    const latest = lot(2, { versionNo: 5 });
    const run = (reread: InboundLot) =>
      closeEach({
        targets,
        close: failOn(2, conflict),
        reread: async () => reread,
        onProgress: () => undefined,
      });

    const changed = await run(latest);
    expect(changed.failures).toEqual([{ lot: latest, reason: 'changed' }]);
    expect(retryableOf(changed.failures)).toEqual([latest]);

    const already = await run(closed(latest));
    expect(already.failures[0]?.reason).toBe('closed');
    expect(retryableOf(already.failures)).toEqual([]);
  });
});
