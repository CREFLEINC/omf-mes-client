import { describe, expect, it } from 'vitest';

import { summarizeAdjustLines, toInventoryAdjustmentCreate } from './adjust-request';
import { adjustLineDraft } from './fixtures';
import type { AdjustHeaderDraft, AdjustLineDraft } from './types';

const header: AdjustHeaderDraft = { reasonCode: 'SAMPLE_AR_A', sendToErp: true };

const build = (
  lines: readonly AdjustLineDraft[],
  overrides: {
    header?: Partial<AdjustHeaderDraft>;
    inventoryCountId?: number | null;
  } = {},
) =>
  toInventoryAdjustmentCreate({
    inventoryCountId: overrides.inventoryCountId ?? null,
    header: { ...header, ...overrides.header },
    lines,
  });

const builtLines = (body: ReturnType<typeof build>) => {
  expect(body).not.toBeNull();

  return body?.lines ?? [];
};

describe('toInventoryAdjustmentCreate — 무엇이 실리는가', () => {
  it('헤더 사유와 ERP 송신 여부가 실린다', () => {
    const body = build([adjustLineDraft()]);

    expect(body?.reasonCode).toBe('SAMPLE_AR_A');
    expect(body?.sendToErp).toBe(true);
  });

  it('차이가 음수면 음수 그대로 실린다', () => {
    const lines = builtLines(build([adjustLineDraft({ adjustmentQtyText: '-20' })]));

    expect(lines[0]?.adjustmentQty).toBe(-20);
  });

  it('차이가 양수면 양수 그대로 실린다', () => {
    const lines = builtLines(build([adjustLineDraft({ adjustmentQtyText: '20' })]));

    expect(lines[0]?.adjustmentQty).toBe(20);
  });

  it('소수점이 있는 차이도 그대로 실린다', () => {
    const lines = builtLines(build([adjustLineDraft({ adjustmentQtyText: '-2.5' })]));

    expect(lines[0]?.adjustmentQty).toBe(-2.5);
  });

  it('위치·품목·단위를 번호로 옮긴다', () => {
    const lines = builtLines(build([adjustLineDraft()]));

    expect(lines[0]).toMatchObject({ locationId: 9401, itemId: 9501, uomId: 9601 });
  });

  it('고른 자재 LOT을 싣는다', () => {
    const lines = builtLines(build([adjustLineDraft({ lotId: '9701' })]));

    expect(lines[0]?.lotId).toBe(9701);
  });

  it('자재 LOT을 고르지 않은 줄은 그 키를 싣지 않는다', () => {
    const lines = builtLines(build([adjustLineDraft({ lotId: '' })]));

    expect(Object.keys(lines[0] ?? {})).not.toContain('lotId');
  });

  it('실사에서 승계한 줄은 원천 라인 번호를 싣는다', () => {
    const lines = builtLines(build([adjustLineDraft({ countLineId: 9111 })]));

    expect(lines[0]?.inventoryCountLineId).toBe(9111);
  });

  it('직접 등록 줄은 원천 라인 키를 싣지 않는다', () => {
    const lines = builtLines(build([adjustLineDraft({ countLineId: null })]));

    expect(Object.keys(lines[0] ?? {})).not.toContain('inventoryCountLineId');
  });

  it('실사에서 불러왔으면 대상 실사가 헤더에 실린다', () => {
    const body = build([adjustLineDraft()], { inventoryCountId: 9101 });

    expect(body?.inventoryCountId).toBe(9101);
  });

  it('직접 등록이면 대상 실사 키가 없다', () => {
    const body = build([adjustLineDraft()], { inventoryCountId: null });

    expect(Object.keys(body ?? {})).not.toContain('inventoryCountId');
  });

  it('ERP 송신을 끄면 거짓이 실린다', () => {
    expect(build([adjustLineDraft()], { header: { sendToErp: false } })?.sendToErp).toBe(false);
  });
});

describe('toInventoryAdjustmentCreate — 무엇이 실리지 않는가', () => {
  it('실사 사유가 있는 줄도 라인 사유 키를 싣지 않는다', () => {
    const lines = builtLines(build([adjustLineDraft({ countReasonCode: 'SAMPLE_VR_A' })]));

    expect(lines).toHaveLength(1);
    expect(Object.keys(lines[0] ?? {})).not.toContain('reasonCode');
  });

  it('전표번호·상태·전기 시각을 싣지 않는다', () => {
    const keys = Object.keys(build([adjustLineDraft()]) ?? {});

    expect(keys).toContain('reasonCode');
    expect(keys).not.toContain('inventoryAdjustmentNo');
    expect(keys).not.toContain('statusCode');
    expect(keys).not.toContain('adjustedAt');
  });

  it('줄번호와 라인 번호를 싣지 않는다', () => {
    const keys = Object.keys(builtLines(build([adjustLineDraft({ countLineId: 9111 })]))[0] ?? {});

    expect(keys).not.toContain('lineNo');
    expect(keys).not.toContain('inventoryAdjustmentLineId');
  });
});

describe('toInventoryAdjustmentCreate — 차이 0인 줄은 빠진다', () => {
  it('차이가 0인 줄이 본문에서 빠진다', () => {
    const lines = builtLines(
      build([
        adjustLineDraft({ key: 'a', adjustmentQtyText: '-20' }),
        adjustLineDraft({ key: 'b', adjustmentQtyText: '0' }),
        adjustLineDraft({ key: 'c', adjustmentQtyText: '5' }),
      ]),
    );

    expect(lines).toHaveLength(2);
    expect(lines.map((line) => line.adjustmentQty)).toEqual([-20, 5]);
  });

  it('빈 글자로 적은 0도 같은 줄로 본다', () => {
    const lines = builtLines(
      build([
        adjustLineDraft({ key: 'a', adjustmentQtyText: '-20' }),
        adjustLineDraft({ key: 'b', adjustmentQtyText: ' 0 ' }),
      ]),
    );

    expect(lines).toHaveLength(1);
  });

  it('모든 줄이 제외되면 본문을 만들지 않는다', () => {
    expect(build([adjustLineDraft({ adjustmentQtyText: '0' })])).toBeNull();
  });
});

describe('toInventoryAdjustmentCreate — 만들지 않는 자리', () => {
  it('줄이 없으면 만들지 않는다', () => {
    expect(build([])).toBeNull();
  });

  it('헤더 사유가 비면 만들지 않는다', () => {
    expect(build([adjustLineDraft()], { header: { reasonCode: '' } })).toBeNull();
  });

  it('헤더 사유가 공백뿐이면 만들지 않는다', () => {
    expect(build([adjustLineDraft()], { header: { reasonCode: '   ' } })).toBeNull();
  });

  it.each([
    ['위치를 고르지 않은 줄', { locationId: '' }],
    ['품목을 고르지 않은 줄', { itemId: '' }],
    ['단위를 고르지 않은 줄', { uomId: '' }],
    ['차이를 치지 않은 줄', { adjustmentQtyText: '' }],
    ['차이를 수로 읽을 수 없는 줄', { adjustmentQtyText: '이십' }],
    ['차이가 「-」뿐인 줄', { adjustmentQtyText: '-' }],
  ])('%s가 하나라도 있으면 만들지 않는다', (_name, patch) => {
    expect(
      build([adjustLineDraft({ key: 'a' }), adjustLineDraft({ key: 'b', ...patch })]),
    ).toBeNull();
  });

  it.each(['0', '-1', '9401x', '1.5'])('번호로 읽을 수 없는 위치 %o은 만들지 않는다', (raw) => {
    expect(build([adjustLineDraft({ locationId: raw })])).toBeNull();
  });

  it('자재 LOT을 번호로 읽을 수 없으면 만들지 않는다', () => {
    expect(build([adjustLineDraft({ lotId: '9701x' })])).toBeNull();
  });

  it('무한대는 수로 보지 않는다', () => {
    expect(build([adjustLineDraft({ adjustmentQtyText: 'Infinity' })])).toBeNull();
  });
});

describe('summarizeAdjustLines', () => {
  it('실릴 줄과 빠질 줄을 갈라 센다', () => {
    expect(
      summarizeAdjustLines([
        adjustLineDraft({ key: 'a', adjustmentQtyText: '-20' }),
        adjustLineDraft({ key: 'b', adjustmentQtyText: '0' }),
        adjustLineDraft({ key: 'c', adjustmentQtyText: '5' }),
      ]),
    ).toEqual({ includedCount: 2, excludedCount: 1 });
  });

  it('빠질 줄이 없으면 0이다', () => {
    expect(summarizeAdjustLines([adjustLineDraft()])).toEqual({
      includedCount: 1,
      excludedCount: 0,
    });
  });

  it('비어 있는 줄은 제외로 세지 않는다', () => {
    expect(summarizeAdjustLines([adjustLineDraft({ adjustmentQtyText: '' })])).toEqual({
      includedCount: 1,
      excludedCount: 0,
    });
  });

  it('확인 창이 센 수와 본문의 줄 수가 같다', () => {
    const lines = [
      adjustLineDraft({ key: 'a', adjustmentQtyText: '-20' }),
      adjustLineDraft({ key: 'b', adjustmentQtyText: '0' }),
      adjustLineDraft({ key: 'c', adjustmentQtyText: '5' }),
    ];

    expect(builtLines(build(lines))).toHaveLength(summarizeAdjustLines(lines).includedCount);
  });
});
