import { describe, expect, it } from 'vitest';

import { emptyFormValues, formValuesFrom, toToolCreate, toToolUpdate } from './mappers';
import { makeTool, toolDueByDate, toolWithoutGuaranteed } from './fixtures';
import type { ToolFormValues } from './types';

const values = (overrides: Partial<ToolFormValues> = {}): ToolFormValues => ({
  ...emptyFormValues('11'),
  moldCode: 'TL-01',
  moldName: '프레스 금형',
  toolTypeCode: 'MOLD',
  ...overrides,
});

describe('formValuesFrom', () => {
  it('상세의 값을 폼 값으로 옮긴다', () => {
    expect(formValuesFrom(toolDueByDate)).toEqual({
      moldCode: 'TL-03',
      moldName: 'TL-03 툴',
      toolTypeCode: 'MOLD',
      plantId: '11',
      cavityCount: '1',
      activeCavityCount: '',
      activeCavityReason: '',
      guaranteedShotCount: '300000',
      pmTriggerTypeCode: 'DATE',
      pmCycleInterval: '6',
      pmCycleUnitCode: 'MONTH',
    });
  });

  it('없는 값은 빈 칸으로 둔다', () => {
    const form = formValuesFrom(toolWithoutGuaranteed);

    expect(form.guaranteedShotCount).toBe('');
    expect(form.pmCycleInterval).toBe('');
    expect(form.pmCycleUnitCode).toBe('');
  });

  it('0 은 0 으로 옮긴다', () => {
    expect(formValuesFrom(makeTool(1, 'TL-99', { cavityCount: 0 })).cavityCount).toBe('0');
  });
});

describe('emptyFormValues', () => {
  it('캐비티 수의 처음 값은 1 이다', () => {
    expect(emptyFormValues('').cavityCount).toBe('1');
  });

  it('판정 기준의 처음 값은 「하지 않음」이다', () => {
    expect(emptyFormValues('').pmTriggerTypeCode).toBe('NONE');
  });

  it('목록에서 고른 공장을 따른다', () => {
    expect(emptyFormValues('12').plantId).toBe('12');
  });
});

describe('toToolUpdate', () => {
  it('공장·상태·누계 타발수·마지막 시행일을 싣지 않는다', () => {
    const body = toToolUpdate(values(), true);

    expect(body).not.toHaveProperty('plantId');
    expect(body).not.toHaveProperty('statusCode');
    expect(body).not.toHaveProperty('currentShotCount');
    expect(body).not.toHaveProperty('lastPmDate');
  });

  it('코드를 고칠 수 없으면 코드를 싣지 않는다', () => {
    expect(toToolUpdate(values(), false)).not.toHaveProperty('moldCode');
    expect(toToolUpdate(values(), true).moldCode).toBe('TL-01');
  });

  it('코드와 이름의 앞뒤 공백을 다듬는다', () => {
    const body = toToolUpdate(values({ moldCode: '  TL-01  ', moldName: '  프레스  ' }), true);

    expect(body.moldCode).toBe('TL-01');
    expect(body.moldName).toBe('프레스');
  });

  it('적정타수가 비면 null 을 보낸다', () => {
    expect(toToolUpdate(values({ guaranteedShotCount: '' }), true).guaranteedShotCount).toBeNull();
  });

  it('적정타수를 수로 보낸다', () => {
    expect(toToolUpdate(values({ guaranteedShotCount: '500000' }), true).guaranteedShotCount).toBe(
      500_000,
    );
  });

  it.each(['NONE', 'SHOT'])('%s 이면 주기를 비워 보낸다', (trigger) => {
    const body = toToolUpdate(
      values({ pmTriggerTypeCode: trigger, pmCycleInterval: '6', pmCycleUnitCode: 'MONTH' }),
      true,
    );

    expect(body.pmCycleInterval).toBeNull();
    expect(body.pmCycleUnitCode).toBeNull();
  });

  it.each(['DATE', 'BOTH'])('%s 이면 주기를 그대로 보낸다', (trigger) => {
    const body = toToolUpdate(
      values({ pmTriggerTypeCode: trigger, pmCycleInterval: '6', pmCycleUnitCode: 'MONTH' }),
      true,
    );

    expect(body.pmCycleInterval).toBe(6);
    expect(body.pmCycleUnitCode).toBe('MONTH');
  });

  it('캐비티 수를 수로 보낸다', () => {
    expect(toToolUpdate(values({ cavityCount: '4' }), true).cavityCount).toBe(4);
  });
});

describe('toToolCreate', () => {
  it('수정 본문에 공장을 더한 형태다', () => {
    const body = toToolCreate(values({ plantId: '12' }));

    expect(body.plantId).toBe(12);
    expect(body.moldCode).toBe('TL-01');
    expect(body.moldName).toBe('프레스 금형');
  });

  it('등록은 코드를 언제나 싣는다', () => {
    expect(toToolCreate(values()).moldCode).toBe('TL-01');
  });
});

describe('사용 캐비티(서버 #1219)', () => {
  it('줄여 쓰면 그 수와 까닭을, 비우면 캐비티 수와 같은 값을 보내고 까닭은 비운다', () => {
    const base = {
      ...emptyFormValues('11'),
      moldCode: 'TL-01',
      moldName: '금형',
      toolTypeCode: 'MOLD',
      cavityCount: '4',
    };
    expect(
      toToolUpdate({ ...base, activeCavityCount: '3', activeCavityReason: ' 4번 막힘 ' }, true),
    ).toMatchObject({
      activeCavityCount: 3,
      activeCavityReason: '4번 막힘',
    });
    expect(
      toToolUpdate({ ...base, activeCavityCount: '', activeCavityReason: '남은 글' }, true),
    ).toMatchObject({
      activeCavityCount: 4,
      activeCavityReason: null,
    });
  });
  it('줄여 쓴 금형만 폼에 수를 채우고, 전부 쓰면 빈 칸이다', () => {
    expect(
      formValuesFrom(
        makeTool(1, 'TL-1', { cavityCount: 4, activeCavityCount: 3, activeCavityReason: '막힘' }),
      ),
    ).toMatchObject({
      activeCavityCount: '3',
      activeCavityReason: '막힘',
    });
    expect(
      formValuesFrom(makeTool(1, 'TL-1', { cavityCount: 4, activeCavityCount: 4 }))
        .activeCavityCount,
    ).toBe('');
  });
});
