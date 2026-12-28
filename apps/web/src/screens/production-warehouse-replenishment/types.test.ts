import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { packageFitDetailOf, packageFitNotesOf, type ReplenishmentLineView } from './types';

const line = (overrides: Partial<ReplenishmentLineView>): ReplenishmentLineView => ({
  id: 1,
  itemCode: '040101-00064',
  itemName: 'RESIN PC',
  uomCode: 'KG',
  requested: 75,
  required: null,
  packageQty: null,
  cartLoadQty: null,
  picked: 0,
  issued: 0,
  shortage: 0,
  lineCodes: [],
  ...overrides,
});

describe('보충 요청 소포장 안내', () => {
  it('맞춘 줄은 상세의 요청 수량 밑에 필요 수량과 소포장 단위를 보인다', () => {
    expect(packageFitDetailOf(line({ required: 60, packageQty: 25 }))).toBe(
      messages.packageFit.detail('60', '75', '25', 'KG'),
    );
  });

  it('맞추지 않은 줄은 안내가 없다', () => {
    expect(packageFitDetailOf(line({}))).toBeNull();
  });

  it('요청 결과에는 맞춘 품목마다 한 줄 — 품목명이 없으면 품목 코드', () => {
    const notes = packageFitNotesOf([
      line({ required: 60, packageQty: 25 }),
      line({ id: 2, itemName: '', itemCode: 'B-01', requested: 30, required: 25, packageQty: 10 }),
      line({ id: 3 }),
    ]);

    expect(notes).toEqual([
      { item: 'RESIN PC', note: messages.packageFit.requested('RESIN PC', '75', '60', '25', 'KG') },
      { item: 'B-01', note: messages.packageFit.requested('B-01', '30', '25', '10', 'KG') },
    ]);
  });
});
