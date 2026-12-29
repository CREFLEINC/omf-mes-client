import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useLotUnits } from './lot-unit';

const useItemLabels = vi.hoisted(() => vi.fn());

vi.mock('./masters', () => ({ useItemLabels }));

const INBOUND = { lotNo: 'RM-1001|300|261117|100330|0001', itemId: 1 };
const RAW = { lotNo: 'M00000320261216000105QZC4A8SQPKAJU', itemId: 2 };
const SEMI = { lotNo: 'M00000320261216000106QZC4A8SQPKAJU-S1', itemId: 3 };

beforeEach(() => {
  useItemLabels.mockReset();
  useItemLabels.mockReturnValue(
    new Map([
      [2, { itemTypeCode: 'RAW_MATERIAL' }],
      [3, { itemTypeCode: 'SEMI_FINISHED' }],
    ]),
  );
});

describe('useLotUnits', () => {
  it('번호만으로 가릴 수 있으면 품목을 묻지 않는다', () => {
    const { result } = renderHook(() => useLotUnits([INBOUND]));

    expect(useItemLabels).toHaveBeenCalledWith([]);
    expect(result.current(INBOUND)).toBe('box');
    expect(result.current({ ...INBOUND, lotNo: `${INBOUND.lotNo}-S1` })).toBe('smallPack');
  });

  it('생산 LOT 과 모양이 같은 번호는 원자재일 때만 가리고 반제품은 가리지 않는다', () => {
    const { result } = renderHook(() => useLotUnits([INBOUND, RAW, SEMI]));

    expect(useItemLabels).toHaveBeenCalledWith([RAW.itemId, SEMI.itemId]);
    expect(result.current(RAW)).toBe('box');
    expect(result.current({ ...RAW, lotNo: `${RAW.lotNo}-S1` })).toBe('smallPack');
    expect(result.current(SEMI)).toBeNull();
  });
});
