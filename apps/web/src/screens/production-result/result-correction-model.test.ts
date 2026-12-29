import { describe, expect, it } from 'vitest';

import {
  buildCorrectBody,
  changedLots,
  createCorrectionDraft,
  defectRowsOf,
  isLotNeeded,
  newestFirst,
  NEW_LOT,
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

describe('newestFirst', () => {
  it('최근 실적을 위로 둔다', () => {
    const rows = newestFirst([
      result(1, 1, '2026-12-03T08:00:00+07:00'),
      result(2, 2, '2026-12-03T09:00:00+07:00'),
      result(3, 3, '2026-12-03T08:00:00+07:00'),
    ]);
    expect(rows.map((row) => row.productionResultId)).toEqual([2, 3, 1]);
  });
});

describe('changedLots', () => {
  it('정정본 배분 중 원본과 수량이 다른 LOT 만 낸다 — 0 이 된 LOT 도 바뀐 LOT 이다', () => {
    const original = {
      ...result(1, 1, '2026-12-03T08:00:00+07:00'),
      lotAllocations: [
        { lotId: 11, lotNo: 'L-11', allocatedQty: 6 },
        { lotId: 12, lotNo: 'L-12', allocatedQty: 4 },
      ],
    };
    const corrected = {
      ...result(2, 2, '2026-12-03T09:00:00+07:00', 1),
      lotAllocations: [
        { lotId: 11, lotNo: 'L-11', allocatedQty: 6 },
        { lotId: 12, lotNo: 'L-12', allocatedQty: 0 },
      ],
    };
    expect(changedLots(original, corrected).map((lot) => lot.lotNo)).toEqual(['L-12']);
    expect(
      changedLots(original, { ...corrected, lotAllocations: original.lotAllocations }),
    ).toEqual([]);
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

describe('isLotNeeded', () => {
  const base = result(1, 1, '2026-12-03T08:00:00+07:00');

  it('배분이 없던 양품 0 실적에 양품을 넣을 때만 LOT 을 고른다', () => {
    const empty = { ...base, goodQty: 0, lotAllocations: [] };
    expect(isLotNeeded(empty, '3')).toBe(true);
    expect(isLotNeeded(empty, '0')).toBe(false);
    expect(isLotNeeded({ ...base, lotAllocations: [] }, '3')).toBe(false);
    expect(
      isLotNeeded({ ...empty, lotAllocations: [{ lotId: 1, lotNo: 'L', allocatedQty: 0 }] }, '3'),
    ).toBe(false);
    expect(
      isLotNeeded(
        { ...empty, lotAllocations: [{ lotId: 1, lotNo: 'L', allocatedQty: 0 }] },
        '3',
        'asked',
      ),
    ).toBe(true);
    expect(isLotNeeded(empty, '3', 'refused')).toBe(false);
  });

  it('LOT 이 필요한데 고르지 않으면 본문을 만들지 않고, 필요 없으면 lotId 를 싣지 않는다', () => {
    const empty = { ...base, goodQty: 0, lotAllocations: [] };
    const draft = { ...createCorrectionDraft(empty), goodQty: '3', reasonCode: 'REJUDGE' };
    expect(buildCorrectBody(empty, draft).errors).toEqual({ lotId: 'lot' });
    expect(buildCorrectBody(empty, { ...draft, lotId: 7 }).body).toEqual({
      reasonCode: 'REJUDGE',
      goodQty: 3,
      lotId: 7,
    });
    expect(
      buildCorrectBody(base, { ...createCorrectionDraft(base), reasonCode: 'MISENTRY', lotId: 7 })
        .body,
    ).toEqual({ reasonCode: 'MISENTRY' });
  });
});

describe('새 LOT에 담는 정정', () => {
  const defectOnly = {
    ...result(1, 1, '2026-12-03T08:00:00+07:00'),
    goodQty: 0,
    lotAllocations: [],
  };

  it('새 LOT을 고르면 LOT 번호 대신 새 LOT 표시를 보낸다', () => {
    const { body } = buildCorrectBody(defectOnly, {
      ...createCorrectionDraft(defectOnly),
      goodQty: '5',
      lotId: NEW_LOT,
      reasonCode: 'TYPO',
    });

    expect(body).toMatchObject({ goodQty: 5, newLot: true });
    expect(body).not.toHaveProperty('lotId');
  });
});
