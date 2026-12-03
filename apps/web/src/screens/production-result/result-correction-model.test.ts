import { describe, expect, it } from 'vitest';

import {
  buildCorrectBody,
  correctableResults,
  createCorrectionDraft,
  defectRowsOf,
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

describe('defectRowsOf', () => {
  it('유형별 불량을 줄로 펴고, 유형 없이 남은 몫은 유형이 빈 줄 하나로 둔다', () => {
    const original = {
      ...result(1, 1, '2026-12-03T08:00:00+07:00'),
      defectQty: 5,
      defects: [
        { defectRecordId: 1, defectCodeId: 31, defectCode: 'D31', defectName: 'A', qty: 3 },
      ],
    };
    expect(defectRowsOf(original).map(({ defectCodeId, qty }) => ({ defectCodeId, qty }))).toEqual([
      { defectCodeId: 31, qty: '3' },
      { defectCodeId: null, qty: '2' },
    ]);
  });
});

describe('buildCorrectBody', () => {
  const original = {
    ...result(1, 1, '2026-12-03T08:00:00+07:00'),
    defects: [{ defectRecordId: 1, defectCodeId: 31, defectCode: 'D31', defectName: 'A', qty: 2 }],
  };

  it('바뀐 양품만 싣고, 불량 줄이 그대로면 불량을 싣지 않는다', () => {
    const draft = { ...createCorrectionDraft(original), reasonCode: 'MISENTRY', goodQty: '8' };
    expect(buildCorrectBody(original, draft)).toEqual({
      body: { reasonCode: 'MISENTRY', goodQty: 8 },
      errors: {},
    });
    expect(
      buildCorrectBody(original, { ...createCorrectionDraft(original), reasonCode: 'MISENTRY' })
        .body,
    ).toEqual({ reasonCode: 'MISENTRY' });
  });

  it('불량 줄이 바뀌면 유형별 내역을, 다 지우면 불량수량 0 을 싣는다', () => {
    const draft = createCorrectionDraft(original);
    expect(
      buildCorrectBody(original, {
        ...draft,
        reasonCode: 'REJUDGE',
        defects: [{ key: 'a', defectCodeId: 32, qty: '2' }],
      }).body,
    ).toEqual({ reasonCode: 'REJUDGE', defects: [{ defectCodeId: 32, qty: 2 }] });
    expect(
      buildCorrectBody(original, { ...draft, reasonCode: 'REJUDGE', defects: [] }).body,
    ).toEqual({ reasonCode: 'REJUDGE', defectQty: 0 });
  });

  it('사유 없음 · 「기타」 내용 없음 · 잘못된 수량 · 덜 찬 불량 줄은 본문을 만들지 않는다', () => {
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
    expect(
      buildCorrectBody(original, {
        ...draft,
        reasonCode: 'MISENTRY',
        defects: [...draft.defects, { key: 'b', defectCodeId: null, qty: '1' }],
      }),
    ).toEqual({ body: null, errors: { defects: 'defects' } });
  });
});
