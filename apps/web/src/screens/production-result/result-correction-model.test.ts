import { describe, expect, it } from 'vitest';

import {
  buildCorrectBody,
  correctableResults,
  createCorrectionDraft,
  type ProductionResult,
} from './result-correction-model';

const result = (
  productionResultId: number,
  resultSequence: number,
  occurredAt: string,
  correctsProductionResultId?: number,
): ProductionResult => ({
  productionResultId,
  productionResultNo: `PR-SYN-${String(productionResultId)}`,
  workOrderId: 701,
  resultSequence,
  goodQty: 10,
  defectQty: 2,
  holdQty: 0,
  scrapQty: 0,
  reworkQty: 0,
  uomId: 1,
  resultSourceCode: 'MANUAL',
  occurredAt,
  workerId: 1,
  statusCode: 'RECORDED',
  ...(correctsProductionResultId === undefined ? {} : { correctsProductionResultId }),
});

describe('correctableResults', () => {
  it('정정된 실적을 빼고 최근 것을 위로 둔다', () => {
    const rows = correctableResults([
      result(1, 1, '2026-12-03T08:00:00+07:00'),
      result(2, 2, '2026-12-03T09:00:00+07:00'),
      result(3, 3, '2026-12-03T08:00:00+07:00', 1),
    ]);
    expect(rows.map((row) => row.productionResultId)).toEqual([2, 3]);
  });
});

describe('buildCorrectBody', () => {
  const original = result(1, 1, '2026-12-03T08:00:00+07:00');

  it('바뀐 수량만 싣고, 사유만 고쳐도 본문을 만든다', () => {
    const draft = { ...createCorrectionDraft(original), reasonCode: 'REJUDGE', defectQty: '3' };
    expect(buildCorrectBody(original, draft)).toEqual({
      body: { reasonCode: 'REJUDGE', defectQty: 3 },
      errors: {},
    });
    expect(
      buildCorrectBody(original, { ...createCorrectionDraft(original), reasonCode: 'MISENTRY' })
        .body,
    ).toEqual({ reasonCode: 'MISENTRY' });
  });

  it('사유 없음 · 「기타」 내용 없음 · 잘못된 수량은 본문을 만들지 않는다', () => {
    const draft = createCorrectionDraft(original);
    expect(buildCorrectBody(original, draft)).toEqual({
      body: null,
      errors: { reasonCode: 'reason' },
    });
    expect(buildCorrectBody(original, { ...draft, reasonCode: 'OTHER', note: '  ' })).toEqual({
      body: null,
      errors: { note: 'note' },
    });
    expect(buildCorrectBody(original, { ...draft, reasonCode: 'MISENTRY', goodQty: '' })).toEqual({
      body: null,
      errors: { goodQty: 'qty' },
    });
  });
});
