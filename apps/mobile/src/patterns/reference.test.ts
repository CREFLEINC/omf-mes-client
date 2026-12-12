import { describe, expect, it } from 'vitest';

import { referenceFromQuery, referenceLabel } from './reference';

interface Lot {
  lotNo: string;
}

const asQuery = <T>(state: { isError?: boolean; isPending?: boolean; data?: Map<number, T> }) => ({
  isError: state.isError ?? false,
  isPending: state.isPending ?? false,
  data: state.data,
});

describe('한 번에 받는 조회의 표기', () => {
  const lots = new Map([[8201, { lotNo: 'FG-2026-000311' }]]);

  it('받았으면 그 값을 보인다', () => {
    const resolve = referenceFromQuery(asQuery({ data: lots }), (lot) => lot.lotNo);

    expect(referenceLabel(resolve(8201))).toBe('FG-2026-000311');
  });

  it('못 받았으면 연결되면 표시된다고 말한다', () => {
    const resolve = referenceFromQuery(asQuery<Lot>({ isError: true }), (lot) => lot.lotNo);

    expect(referenceLabel(resolve(8201))).toBe('연결되면 표시됩니다');
  });

  it('받는 중이면 받는 중이라고 말한다', () => {
    const resolve = referenceFromQuery(asQuery<Lot>({ isPending: true }), (lot) => lot.lotNo);

    expect(referenceLabel(resolve(8201))).toBe('이름 불러오는 중');
  });

  it('받았는데 그 안에 없으면 없다고 말한다', () => {
    const resolve = referenceFromQuery(asQuery({ data: lots }), (lot) => lot.lotNo);

    expect(referenceLabel(resolve(9999))).toBe('알 수 없음');
  });

  it('번호가 없으면 빈 값으로 둔다', () => {
    const resolve = referenceFromQuery(asQuery({ data: lots }), (lot) => lot.lotNo);

    expect(referenceLabel(resolve(null))).toBe('—');
  });
});
