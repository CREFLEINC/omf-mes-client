import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { GROUP_FORM_FIELDS, validateGroup } from './group-validation';
import type { GroupFormValues } from './types';

const t = messages.equipmentMaster.validation;

const valid: GroupFormValues = {
  plantId: '11',
  groupCode: 'GRP-A',
  groupName: '프레스 구역',
  nameVi: '',
  groupTypeCode: 'LINE',
  parentGroupId: '',
  defaultFgLocationId: '',
  departmentId: '',
  expectedStopPct: '',
};

const NONE: ReadonlySet<number> = new Set();

const create = { mode: 'create' as const, cycleBlockedIds: NONE };
const edit = { mode: 'edit' as const, cycleBlockedIds: NONE };

describe('GROUP_FORM_FIELDS', () => {
  it('폼이 가진 칸을 전부 담는다', () => {
    expect([...GROUP_FORM_FIELDS].sort()).toEqual(
      [
        'groupCode',
        'groupName',
        'groupTypeCode',
        'nameVi',
        'parentGroupId',
        'plantId',
        'defaultFgLocationId',
        'expectedStopPct',
      ].sort(),
    );
  });
});

describe('validateGroup', () => {
  it('제대로 채운 값에는 오류가 없다', () => {
    expect(validateGroup(valid, create)).toEqual({});
    expect(validateGroup(valid, edit)).toEqual({});
  });

  it('수정에서 코드·이름·유형이 비면 필수 오류를 낸다', () => {
    const errors = validateGroup(
      { ...valid, groupCode: '', groupName: '', groupTypeCode: '' },
      edit,
    );

    expect(errors.groupCode).toBe(t.required);
    expect(errors.groupName).toBe(t.required);
    expect(errors.groupTypeCode).toBe(t.required);
  });

  it('등록에서는 코드를 비워도 막지 않는다', () => {
    expect(validateGroup({ ...valid, groupCode: '' }, create).groupCode).toBeUndefined();
    expect(validateGroup({ ...valid, groupCode: '   ' }, create).groupCode).toBeUndefined();
  });

  it('수정에서 공백만 있는 코드는 필수와 다른 사유로 막는다', () => {
    expect(validateGroup({ ...valid, groupCode: '   ' }, edit).groupCode).toBe(t.codeBlank);
  });

  it('공백만 있는 이름도 막는다', () => {
    expect(validateGroup({ ...valid, groupName: '   ' }, create).groupName).toBe(t.required);
  });

  it('공장은 등록에서만 필수다', () => {
    expect(validateGroup({ ...valid, plantId: '' }, create).plantId).toBe(t.required);
    expect(validateGroup({ ...valid, plantId: '' }, edit).plantId).toBeUndefined();
  });

  it('상위로 고르면 순환이 생기는 그룹을 막는다', () => {
    const blocked = validateGroup(
      { ...valid, parentGroupId: '101' },
      { mode: 'edit', cycleBlockedIds: new Set([101, 111]) },
    );

    expect(blocked.parentGroupId).toBe(t.parentCycle);
  });

  it('순환을 만들지 않는 상위는 통과시킨다', () => {
    const ok = validateGroup(
      { ...valid, parentGroupId: '202' },
      { mode: 'edit', cycleBlockedIds: new Set([101, 111]) },
    );

    expect(ok.parentGroupId).toBeUndefined();
  });

  it('상위를 고르지 않으면 순환 검사를 하지 않는다', () => {
    const ok = validateGroup(
      { ...valid, parentGroupId: '' },
      { mode: 'edit', cycleBlockedIds: new Set([101]) },
    );

    expect(ok.parentGroupId).toBeUndefined();
  });
});

describe('예상 중단 비율', () => {
  const errorOf = (expectedStopPct: string) =>
    validateGroup({ ...valid, expectedStopPct }, { mode: 'create', cycleBlockedIds: new Set() })
      .expectedStopPct;

  it.each(['', '0', '10', '12.5', '99.99'])('「%s」은 받는다', (value) => {
    expect(errorOf(value)).toBeUndefined();
  });
  it.each(['100', '-1', '1.234', 'abc'])('「%s」은 거부한다', (value) => {
    expect(errorOf(value)).toBeDefined();
  });
});
