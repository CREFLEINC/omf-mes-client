import { describe, expect, it } from 'vitest';

import { makeRatio } from './fixtures';
import { formValuesFrom, scopeFrom, toRatioCreate, toRatioUpdate } from './mappers';
import { emptyRatioForm } from './options';
import type { RatioFormValues } from './types';

const form = (overrides: Partial<RatioFormValues> = {}): RatioFormValues => ({
  ...emptyRatioForm(),
  ratio: '0.25',
  effectiveFrom: '2026-01-01',
  ...overrides,
});

describe('폼 채우기', () => {
  it('지정한 축만 값을 갖는다', () => {
    expect(scopeFrom(makeRatio(1, 1, { itemId: 21 }))).toEqual({
      itemId: '21',
      processId: '',
      plantId: '',
      businessUnitId: '',
    });
  });

  it('아무 축도 없으면 넷 다 빈다 — 그것이 전체다', () => {
    expect(scopeFrom(makeRatio(1, 1))).toEqual({
      itemId: '',
      processId: '',
      plantId: '',
      businessUnitId: '',
    });
  });

  it('비율을 문자열로 든다', () => {
    expect(formValuesFrom(makeRatio(1, 0.25)).ratio).toBe('0.25');
  });

  it('값이 없으면 빈 칸이다', () => {
    expect(formValuesFrom(makeRatio(1, 0, { valueNumeric: null })).ratio).toBe('');
  });

  it('끝이 없으면 종료일 칸이 빈다', () => {
    expect(formValuesFrom(makeRatio(1, 1)).effectiveTo).toBe('');
  });
});

describe('등록 본문', () => {
  it('비율 코드를 화면이 붙인다', () => {
    expect(toRatioCreate(form()).policyCode).toBe('SHOT_CONVERSION_RATIO');
  });

  it('쓰지 않는 값 칸을 싣지 않는다', () => {
    const body = toRatioCreate(form());

    expect(body.valueNumeric).toBe(0.25);
    expect('valueText' in body).toBe(false);
    expect('valueBoolean' in body).toBe(false);
  });

  it('고른 축은 식별자가 된다', () => {
    const body = toRatioCreate(
      form({ scope: { itemId: '21', processId: '', plantId: '11', businessUnitId: '' } }),
    );

    expect(body.itemId).toBe(21);
    expect(body.plantId).toBe(11);
  });

  it('고르지 않은 축은 없음으로 싣는다', () => {
    const body = toRatioCreate(form());

    expect(body.itemId).toBeNull();
    expect(body.processId).toBeNull();
    expect(body.plantId).toBeNull();
    expect(body.businessUnitId).toBeNull();
  });

  it('읽을 수 없는 축은 고르지 않은 것으로 다룬다', () => {
    const body = toRatioCreate(
      form({ scope: { itemId: '전체', processId: '0', plantId: '-3', businessUnitId: '1.5' } }),
    );

    expect(body.itemId).toBeNull();
    expect(body.processId).toBeNull();
    expect(body.plantId).toBeNull();
    expect(body.businessUnitId).toBeNull();
  });

  it('종료일이 비면 끝이 없는 것으로 싣는다', () => {
    expect(toRatioCreate(form({ effectiveTo: '' })).effectiveTo).toBeNull();
  });

  it('종료일이 있으면 그대로 싣는다', () => {
    expect(toRatioCreate(form({ effectiveTo: '2026-12-31' })).effectiveTo).toBe('2026-12-31');
  });
});

describe('수정 본문', () => {
  it('정책 코드와 범위 축을 싣지 않는다', () => {
    const body = toRatioUpdate(
      form({ scope: { itemId: '21', processId: '', plantId: '', businessUnitId: '' } }),
    );

    expect('policyCode' in body).toBe(false);
    expect('itemId' in body).toBe(false);
    expect('plantId' in body).toBe(false);
  });

  it('쓰지 않는 값 칸을 비우도록 못박는다', () => {
    const body = toRatioUpdate(form());

    expect(body.valueNumeric).toBe(0.25);
    expect(body.valueText).toBeNull();
    expect(body.valueBoolean).toBeNull();
  });

  it('유효기간을 함께 싣는다', () => {
    const body = toRatioUpdate(form({ effectiveFrom: '2026-02-01', effectiveTo: '2026-12-31' }));

    expect(body.effectiveFrom).toBe('2026-02-01');
    expect(body.effectiveTo).toBe('2026-12-31');
  });
});
