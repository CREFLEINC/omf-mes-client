import { describe, expect, it } from 'vitest';

import { validateCode, type CodeHierarchyContext } from './code-validation';
import { deepHierarchyFixtures, hierarchyFixtures, legacyThreeLevelFixtures } from './fixtures';
import type { CodeFormValues } from './types';

const context = (editingId: number | null, savedParentId = ''): CodeHierarchyContext => ({
  items: hierarchyFixtures,
  editingId,
  savedParentId,
});

const values = (patch: Partial<CodeFormValues> = {}): CodeFormValues => ({
  code: 'DF-30',
  name: '신규',
  nameKo: '',
  nameVi: '',
  parentId: '',
  ...patch,
});

describe('validateCode — 필수 입력', () => {
  it('코드가 비어 있으면 막는다', () => {
    expect(validateCode(values({ code: '' }), context(null)).code).toBe('필수 입력 항목입니다.');
  });

  it('코드가 공백만이면 사유를 나눠서 낸다', () => {
    expect(validateCode(values({ code: '   ' }), context(null)).code).toBe(
      '코드는 공백만으로 지정할 수 없습니다.',
    );
  });

  it('명칭이 비었거나 공백만이면 막는다', () => {
    expect(validateCode(values({ name: '' }), context(null)).name).toBe('필수 입력 항목입니다.');
    expect(validateCode(values({ name: '   ' }), context(null)).name).toBe('필수 입력 항목입니다.');
  });

  it('필수 입력이 갖춰지고 상위가 비어 있으면 통과한다 — 대분류 등록', () => {
    expect(validateCode(values(), context(null))).toEqual({});
  });
});

describe('validateCode — 차단 R1 자기참조', () => {
  it('자기 자신을 상위로 지정할 수 없다', () => {
    expect(validateCode(values({ parentId: '1001' }), context(1001)).parentId).toBe(
      '자기 자신을 상위로 지정할 수 없습니다.',
    );
  });

  it('다른 대분류를 고르면 통과한다', () => {
    expect(validateCode(values({ parentId: '1004' }), context(1002))).toEqual({});
  });
});

describe('validateCode — 차단 R2 3계층 금지', () => {
  it('상세 코드를 상위로 지정할 수 없다', () => {
    expect(validateCode(values({ parentId: '1002' }), context(null)).parentId).toBe(
      '상위는 대분류만 지정할 수 있습니다. 계층은 2단계까지입니다.',
    );
  });

  it('대분류를 상위로 지정하면 통과한다', () => {
    expect(validateCode(values({ parentId: '1001' }), context(null))).toEqual({});
  });

  it('목록에 없는 상위는 화면에서 막지 않는다', () => {
    expect(validateCode(values({ parentId: '9999' }), context(null))).toEqual({});
  });

  it('미사용 대분류를 상위로 고르는 것은 막지 않는다', () => {
    expect(validateCode(values({ parentId: '1006' }), context(null))).toEqual({});
  });
});

describe('validateCode — 차단 R3 하위가 있는 코드', () => {
  it('하위가 있는 코드에 상위를 새로 지정할 수 없다', () => {
    expect(validateCode(values({ parentId: '1004' }), context(1001)).parentId).toBe(
      '하위 코드가 있어 상위를 지정할 수 없습니다. 계층은 2단계까지입니다.',
    );
  });

  it('하위가 있어도 상위를 비워 두는 것은 막지 않는다', () => {
    expect(validateCode(values({ parentId: '' }), context(1001))).toEqual({});
  });

  it('하위가 없으면 상위를 지정할 수 있다', () => {
    expect(validateCode(values({ parentId: '1001' }), context(1006))).toEqual({});
  });

  it('자기참조가 더 정확한 사유이면 그쪽을 먼저 낸다', () => {
    expect(validateCode(values({ parentId: '1001' }), context(1001)).parentId).toBe(
      '자기 자신을 상위로 지정할 수 없습니다.',
    );
  });
});

describe('validateCode — R3는 상위를 바꾸려 할 때만 발동한다', () => {
  const legacyContext = (savedParentId: string): CodeHierarchyContext => ({
    items: legacyThreeLevelFixtures,
    editingId: 4002,
    savedParentId,
  });

  it('상위를 그대로 둔 채 명칭만 고치는 것은 막지 않는다', () => {
    const errors = validateCode(
      {
        code: 'DF-41',
        name: '체결 불량',
        nameKo: '',
        nameVi: '',
        parentId: '4001',
      },
      legacyContext('4001'),
    );

    expect(errors).toEqual({});
  });

  it('상위를 다른 값으로 바꾸려 하면 막는다', () => {
    const errors = validateCode(
      { code: 'DF-41', name: '체결', nameKo: '', nameVi: '', parentId: '4003' },
      legacyContext('4001'),
    );

    expect(errors.parentId).toBe(
      '하위 코드가 있어 상위를 지정할 수 없습니다. 계층은 2단계까지입니다.',
    );
  });

  it('상위를 비우는 것은 막지 않는다 — 계층이 얕아지는 방향이다', () => {
    expect(
      validateCode(
        { code: 'DF-41', name: '체결', nameKo: '', nameVi: '', parentId: '' },
        legacyContext('4001'),
      ),
    ).toEqual({});
  });

  it('저장된 상위가 없던 코드에 상위를 새로 붙이면 여전히 막힌다', () => {
    const errors = validateCode(
      { code: 'DF-40', name: '조립', nameKo: '', nameVi: '', parentId: '4003' },
      { items: legacyThreeLevelFixtures, editingId: 4001, savedParentId: '' },
    );

    expect(errors.parentId).toBe(
      '하위 코드가 있어 상위를 지정할 수 없습니다. 계층은 2단계까지입니다.',
    );
  });

  it('상위를 그대로 둬도 자기참조이면 막는다 — R1이 먼저다', () => {
    const errors = validateCode(
      { code: 'DF-41', name: '체결', nameKo: '', nameVi: '', parentId: '4002' },
      legacyContext('4002'),
    );

    expect(errors.parentId).toBe('자기 자신을 상위로 지정할 수 없습니다.');
  });
});

describe('validateCode — R2도 상위를 바꾸려 할 때만 발동한다', () => {
  const deepContext = (editingId: number, savedParentId: string): CodeHierarchyContext => ({
    items: deepHierarchyFixtures,
    editingId,
    savedParentId,
  });

  it('상위가 상세 코드여도 그대로 둔 채 명칭만 고치는 것은 막지 않는다', () => {
    expect(
      validateCode(
        {
          code: 'DF-53',
          name: '미세 기포 다수',
          nameKo: '',
          nameVi: '',
          parentId: '5003',
        },
        deepContext(5004, '5003'),
      ),
    ).toEqual({});
  });

  it('상위를 다른 상세 코드로 바꾸려 하면 막는다', () => {
    expect(
      validateCode(
        {
          code: 'DF-53',
          name: '미세 기포',
          nameKo: '',
          nameVi: '',
          parentId: '5002',
        },
        deepContext(5004, '5003'),
      ).parentId,
    ).toBe('상위는 대분류만 지정할 수 있습니다. 계층은 2단계까지입니다.');
  });

  it('대분류를 새로 상위로 지정하는 정상 흐름은 통과한다', () => {
    expect(
      validateCode(
        {
          code: 'DF-53',
          name: '미세 기포',
          nameKo: '',
          nameVi: '',
          parentId: '5001',
        },
        deepContext(5004, '5003'),
      ),
    ).toEqual({});
  });

  it('상위가 상세 코드이면서 하위도 가진 행도 명칭만 고칠 수 있다', () => {
    expect(
      validateCode(
        {
          code: 'DF-52',
          name: '기포 다수',
          nameKo: '',
          nameVi: '',
          parentId: '5002',
        },
        deepContext(5003, '5002'),
      ),
    ).toEqual({});
  });

  it('그 행이 상위를 바꾸려 하면 하위가 있다는 사유로 막힌다', () => {
    expect(
      validateCode(
        { code: 'DF-52', name: '기포', nameKo: '', nameVi: '', parentId: '5001' },
        deepContext(5003, '5002'),
      ).parentId,
    ).toBe('하위 코드가 있어 상위를 지정할 수 없습니다. 계층은 2단계까지입니다.');
  });
});

describe('validateCode — 등록에서는 저장된 상위를 보지 않는다', () => {
  const createContext = (savedParentId: string): CodeHierarchyContext => ({
    items: hierarchyFixtures,
    editingId: null,
    savedParentId,
  });

  it('씨앗이 상세 코드이면 그 값을 그대로 넘겨도 R2가 막는다', () => {
    expect(
      validateCode(
        { code: 'DF-99', name: '신규', nameKo: '', nameVi: '', parentId: '1002' },
        createContext('1002'),
      ).parentId,
    ).toBe('상위는 대분류만 지정할 수 있습니다. 계층은 2단계까지입니다.');
  });

  it('씨앗을 빈 값으로 넘겨도 같은 결과다 — 호출자에 기대지 않는다', () => {
    expect(
      validateCode(
        { code: 'DF-99', name: '신규', nameKo: '', nameVi: '', parentId: '1002' },
        createContext(''),
      ).parentId,
    ).toBe('상위는 대분류만 지정할 수 있습니다. 계층은 2단계까지입니다.');
  });

  it('대분류를 씨앗으로 한 상세 등록은 통과한다', () => {
    expect(
      validateCode(
        { code: 'DF-99', name: '신규', nameKo: '', nameVi: '', parentId: '1001' },
        createContext('1001'),
      ),
    ).toEqual({});
  });

  it('씨앗이 하위를 가진 대분류여도 등록은 통과한다', () => {
    expect(
      validateCode(
        { code: 'DF-13', name: '눌림', nameKo: '', nameVi: '', parentId: '1001' },
        createContext('1001'),
      ),
    ).toEqual({});
  });

  it('상위를 비운 대분류 등록은 그대로 통과한다', () => {
    expect(
      validateCode(
        { code: 'DF-99', name: '신규', nameKo: '', nameVi: '', parentId: '' },
        createContext(''),
      ),
    ).toEqual({});
  });
});

describe('validateCode — 여러 오류', () => {
  it('입력 오류와 계층 차단을 함께 낸다', () => {
    const errors = validateCode(
      values({ code: '', name: '  ', nameKo: '', nameVi: '', parentId: '1002' }),
      context(null),
    );

    expect(errors.code).toBe('필수 입력 항목입니다.');
    expect(errors.name).toBe('필수 입력 항목입니다.');
    expect(errors.parentId).toBe('상위는 대분류만 지정할 수 있습니다. 계층은 2단계까지입니다.');
  });
});
