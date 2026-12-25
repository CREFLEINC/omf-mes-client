import { describe, expect, it } from 'vitest';

import { parseTodayCards, serializeTodayCards } from './today-cards';

const TODAY = '2026-12-25';
const YESTERDAY = '2026-12-24';

const card = (inboundLotId: number) => ({
  inboundLotId,
  inboundLotNo: `IL-${String(inboundLotId)}`,
  created: true,
  registered: new Map(),
});

const idsOf = (raw: string | null, businessDate = TODAY) => {
  const { cards, carriedIds } = parseTodayCards(raw, businessDate);

  return { today: cards.map((each) => each.inboundLotId), carried: carriedIds };
};

describe('이 기기에서 스캔한 입하 기록', () => {
  it('같은 날에는 오늘 스캔분과 지난 스캔분을 그대로 되살린다', () => {
    expect(idsOf(serializeTodayCards([card(3)], TODAY, [1]))).toEqual({ today: [3], carried: [1] });
  });

  it('날짜가 바뀌면 오늘 목록은 비우고 스캔한 입하는 지난 스캔분으로 넘긴다', () => {
    expect(idsOf(serializeTodayCards([card(3), card(4)], YESTERDAY, [1, 3]))).toEqual({
      today: [],
      carried: [1, 3, 4],
    });
  });

  it('지난 스캔분은 최근 200건만 남긴다', () => {
    const many = Array.from({ length: 250 }, (_, index) => index + 1);
    const { carried } = idsOf(serializeTodayCards([], YESTERDAY, many));

    expect(carried).toHaveLength(200);
    expect(carried.at(-1)).toBe(250);
  });

  it('지난 스캔분 칸이 없는 이전 버전 기록도 읽는다', () => {
    const old = JSON.stringify({
      businessDate: YESTERDAY,
      lots: [{ inboundLotId: 7, inboundLotNo: 'IL-7' }],
    });

    expect(idsOf(old)).toEqual({ today: [], carried: [7] });
  });

  it.each([null, '', '{', 'null', '{"lots":1}'])(
    '읽을 수 없는 기록(%s)은 빈 목록으로 본다',
    (raw) => {
      expect(idsOf(raw)).toEqual({ today: [], carried: [] });
    },
  );
});
