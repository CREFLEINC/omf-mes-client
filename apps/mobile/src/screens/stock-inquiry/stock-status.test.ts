import { describe, expect, it } from 'vitest';

import { stockStatusOf } from './stock-status';

const statusOf = (over: Partial<Parameters<typeof stockStatusOf>[0]>): string | null =>
  stockStatusOf({
    qualityStatusCode: 'NORMAL',
    inventoryStatusCode: 'AVAILABLE',
    heldLotCount: 0,
    blockedQty: 0,
    ...over,
  })?.text ?? null;

describe('stockStatusOf', () => {
  it('정상 재고는 상태가 없다', () => {
    expect(statusOf({})).toBeNull();
    expect(statusOf({ qualityStatusCode: null, inventoryStatusCode: null })).toBeNull();
  });

  it('품질 상태를 보류보다 먼저 보인다', () => {
    expect(statusOf({ qualityStatusCode: 'DEFECTIVE', heldLotCount: 1 })).toBe('불량');
    expect(statusOf({ qualityStatusCode: 'SCRAPPED' })).toBe('폐기');
    expect(statusOf({ qualityStatusCode: 'INSPECTION_PENDING' })).toBe('검사 대기');
  });

  it('보류와 차단을 가른다', () => {
    expect(statusOf({ heldLotCount: 1, blockedQty: 10 })).toBe('보류');
    expect(statusOf({ inventoryStatusCode: 'ON_HOLD', blockedQty: 10 })).toBe('보류');
    expect(statusOf({ inventoryStatusCode: 'BLOCKED', blockedQty: 10 })).toBe('차단');
  });

  it('상태가 섞여 하나로 정할 수 없으면 일부 보류로 보인다', () => {
    expect(statusOf({ qualityStatusCode: null, blockedQty: 3 })).toBe('일부 보류');
  });

  it('모르는 품질 상태는 숨기지 않고 코드로 보인다', () => {
    expect(statusOf({ qualityStatusCode: 'QUARANTINE' })).toBe('QUARANTINE');
  });
});
