import type { InboundLot, InboundLotDetail } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { boardOf, type BoardSource } from './board';

const lot = (inboundLotId: number, over: Partial<InboundLot> = {}): InboundLot =>
  ({
    inboundLotId,
    statusCode: 'RECEIVING',
    versionNo: 1,
    reopenable: false,
    reopenBlockerCode: null,
    ...over,
  }) as InboundLot;

const detail = (inboundLotId: number, over: Partial<InboundLot> = {}): InboundLotDetail => ({
  ...lot(inboundLotId, over),
  lots: [],
  events: [],
});

const board = (over: Partial<BoardSource> = {}) => {
  const { mine, others, done } = boardOf({
    cardIds: [],
    carriedIds: [],
    details: [],
    closable: [],
    reopenable: [],
    ...over,
  });

  return {
    mine: mine.map((each) => each.inboundLotId),
    others: others.map((each) => each.inboundLotId),
    done: done.map((each) => [each.lot.inboundLotId, each.canReopen]),
  };
};

describe('입하 목록 나누기', () => {
  it('이 기기에서 스캔한 입하와 다른 기기의 입하를 가른다', () => {
    expect(
      board({ cardIds: [2], details: [detail(2)], closable: [lot(1), lot(2), lot(3)] }),
    ).toEqual({ mine: [2], others: [1, 3], done: [] });
  });

  it('목록 조회가 끝나지 않았어도 방금 스캔한 입하는 이 기기에 보인다', () => {
    expect(board({ cardIds: [2], details: [detail(2)] }).mine).toEqual([2]);
  });

  it('지난 날짜에 스캔하고 아직 마감하지 않은 입하도 이 기기의 것이다', () => {
    expect(board({ carriedIds: [1, 9], closable: [lot(1), lot(3)] })).toEqual({
      mine: [1],
      others: [3],
      done: [],
    });
  });

  it('마감한 입하는 목록이 옛것이어도 입하 중에 남지 않는다', () => {
    expect(
      board({
        cardIds: [1],
        details: [
          detail(1, { statusCode: 'RECEIVED', versionNo: 2, reopenable: true }),
          detail(3, { statusCode: 'RECEIVED', versionNo: 2 }),
        ],
        closable: [lot(1), lot(3)],
      }),
    ).toEqual({ mine: [], others: [], done: [[1, true]] });
  });

  it('상세가 목록보다 옛것이면 목록의 상태를 따른다', () => {
    expect(
      board({
        cardIds: [1],
        details: [detail(1, { versionNo: 1 })],
        reopenable: [lot(1, { statusCode: 'RECEIVED', versionNo: 2, reopenable: true })],
      }),
    ).toEqual({ mine: [], others: [], done: [[1, true]] });
  });

  it('마감 취소할 수 없는 오늘 마감분은 단추 없이 남기고, 등록이 모두 해제된 입하는 뺀다', () => {
    expect(
      board({
        cardIds: [1, 2],
        details: [detail(1, { statusCode: 'RECEIVED' }), detail(2, { statusCode: 'VOIDED' })],
        reopenable: [lot(5, { statusCode: 'RECEIVED', reopenable: true })],
      }).done,
    ).toEqual([
      [5, true],
      [1, false],
    ]);
  });

  it('같은 품목이 입하 중이라 막힌 마감분은 이유를 볼 수 있게 단추를 남긴다', () => {
    expect(
      board({
        cardIds: [1],
        details: [detail(1, { statusCode: 'RECEIVED', reopenBlockerCode: 'OPEN_RECEIPT_EXISTS' })],
      }).done,
    ).toEqual([[1, true]]);
  });
});
