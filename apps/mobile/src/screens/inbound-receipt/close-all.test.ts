import type { InboundLot, InboundLotBulkCloseItem } from '@omf-mes/api-client';
import { NETWORK_ERROR } from '@omf-mes/api-client';
import { describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../../patterns/request';
import {
  CLOSE_BATCH_SIZE,
  closeBatches,
  closeBatchesOf,
  retryBatchesOf,
  retryableOf,
  type CloseBatch,
} from './close-all';

const NOW = new Date('2026-12-30T01:00:00.000Z');

const lot = (inboundLotId: number, over: Partial<InboundLot> = {}): InboundLot =>
  ({ inboundLotId, statusCode: 'RECEIVING', versionNo: 3, ...over }) as InboundLot;

const lotsOf = (count: number): InboundLot[] =>
  Array.from({ length: count }, (_, index) => lot(index + 1));

const targets = lotsOf(3);

const answer =
  (codes: Record<number, string> = {}) =>
  async ({ lots }: CloseBatch): Promise<InboundLotBulkCloseItem[]> =>
    lots.map(({ inboundLotId }) => {
      const code = codes[inboundLotId];

      return code === undefined
        ? { inboundLotId, closed: true, versionNo: 4, iqcRequestId: 7001 }
        : { inboundLotId, closed: false, error: { code, message: '' } };
    });

const same = async (each: InboundLot): Promise<InboundLot> => each;

describe('입하 전체 마감', () => {
  it('모든 품목을 한 번에 보낸다', async () => {
    const send = vi.fn(answer());
    const outcome = await closeBatches({
      batches: closeBatchesOf(targets, NOW),
      send,
      reread: same,
    });

    expect(send).toHaveBeenCalledTimes(1);
    expect(outcome.failures).toEqual([]);
    expect(outcome.closed).toEqual(
      [1, 2, 3].map((inboundLotId) => ({ inboundLotId, versionNo: 4 })),
    );
  });

  it('한 번에 보낼 수 있는 수를 넘으면 나눠 보낸다', () => {
    const batches = closeBatchesOf(lotsOf(CLOSE_BATCH_SIZE + 1), NOW);

    expect(batches.map(({ lots }) => lots.length)).toEqual([CLOSE_BATCH_SIZE, 1]);
    expect(new Set(batches.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(2);
  });

  it('마감하지 못한 품목만 실패로 남기고, 다시 시도는 새 키로 보낸다', async () => {
    const batches = closeBatchesOf(targets, NOW);
    const outcome = await closeBatches({
      batches,
      send: answer({ 2: 'NOT_FOUND' }),
      reread: same,
    });

    expect(outcome.closed.map(({ inboundLotId }) => inboundLotId)).toEqual([1, 3]);
    expect(outcome.failures).toEqual([{ lot: targets[1], reason: 'failed' }]);

    const [retry] = retryBatchesOf(outcome, NOW);
    expect(retry?.lots).toEqual([targets[1]]);
    expect(retry?.idempotencyKey).not.toBe(batches[0]?.idempotencyKey);
  });

  it('연결이 끊기면 멈추고, 다시 시도는 답을 못 받은 요청을 같은 키로 보낸다', async () => {
    const batches = closeBatchesOf(lotsOf(CLOSE_BATCH_SIZE * 2 + 1), NOW);
    const send = vi.fn(async (batch: CloseBatch) => {
      if (batch === batches[1]) throw new ApiRequestError(NETWORK_ERROR);

      return answer()(batch);
    });
    const outcome = await closeBatches({ batches, send, reread: same });

    expect(send).toHaveBeenCalledTimes(2);
    expect(outcome.closed).toHaveLength(CLOSE_BATCH_SIZE);
    expect(outcome.failures).toHaveLength(CLOSE_BATCH_SIZE + 1);
    expect(new Set(outcome.failures.map(({ reason }) => reason))).toEqual(new Set(['network']));
    expect(retryBatchesOf(outcome, NOW)).toEqual(batches.slice(1));
  });

  it('서버 오류면 같은 키로, 거절이면 새 키로 다시 보낸다', async () => {
    const batches = closeBatchesOf(targets, NOW);
    const failWith = (status: number) =>
      closeBatches({
        batches,
        send: async () => {
          throw new ApiRequestError({ kind: 'http', status });
        },
        reread: same,
      });

    const broken = await failWith(500);
    expect(broken.failures.map(({ reason }) => reason)).toEqual(['failed', 'failed', 'failed']);
    expect(retryBatchesOf(broken, NOW)).toEqual(batches);

    const refused = retryBatchesOf(await failWith(401), NOW);
    expect(refused.map(({ lots }) => lots)).toEqual([targets]);
    expect(refused[0]?.idempotencyKey).not.toBe(batches[0]?.idempotencyKey);
  });

  it('다른 기기에서 바뀐 품목은 다시 읽어, 이미 마감됐으면 다시 시도에서 뺀다', async () => {
    const latest = lot(2, { versionNo: 5 });
    const run = (code: string, reread: InboundLot) =>
      closeBatches({
        batches: closeBatchesOf(targets, NOW),
        send: answer({ 2: code }),
        reread: async () => reread,
      });

    const changed = await run('VERSION_CONFLICT', latest);
    expect(changed.failures).toEqual([{ lot: latest, reason: 'changed' }]);
    expect(retryBatchesOf(changed, NOW)[0]?.lots).toEqual([latest]);

    const already = await run('STATE_LOCKED', { ...latest, statusCode: 'RECEIVED' });
    expect(already.failures[0]?.reason).toBe('closed');
    expect(retryableOf(already.failures)).toEqual([]);
    expect(retryBatchesOf(already, NOW)).toEqual([]);
  });
});
