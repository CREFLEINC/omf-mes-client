import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it } from 'vitest';

import {
  planProcessIdsOf,
  shiftLabel,
  shiftOptionsKeeping,
  shiftsForProcessTypes,
} from './plan-shifts';

describe('shiftLabel — 교대 이름(omf-all-around#501)', () => {
  afterEach(() => setLocale('ko'));

  it('한국어 화면은 등록 이름 그대로다', () => {
    expect(shiftLabel({ shiftCode: 'DAY', shiftName: '주간' })).toBe('주간');
  });

  it('베트남어 화면은 표준 코드만 번역하고 나머지는 등록 이름을 쓴다', () => {
    setLocale('vi');
    expect(shiftLabel({ shiftCode: 'DAY', shiftName: '주간' })).toBe('Ca ngày');
    expect(shiftLabel({ shiftCode: 'NIGHT', shiftName: '야간' })).toBe('Ca đêm');
    expect(shiftLabel({ shiftCode: 'SWING', shiftName: '중간조' })).toBe('중간조');
  });
});

describe('shiftsForProcessTypes — 공정 유형에 쓰는 교대(서버 #1526 규칙)', () => {
  const shift = (id: number, processTypeCode: string | null) => ({ id, processTypeCode });
  const plant = [
    shift(1, 'MACHINING'),
    shift(2, 'MACHINING'),
    shift(3, 'ASSEMBLY'),
    shift(4, 'ASSEMBLY'),
    shift(5, null),
  ];
  const ids = (shifts: readonly { id: number }[]) => shifts.map((each) => each.id);

  it('그 유형 교대가 있으면 그 유형만 쓴다', () => {
    expect(ids(shiftsForProcessTypes(plant, ['ASSEMBLY']))).toEqual([3, 4]);
  });

  it('그 유형 교대가 없으면 공통 교대를 쓴다', () => {
    expect(ids(shiftsForProcessTypes(plant, ['INSPECTION']))).toEqual([5]);
  });

  it('유형 여럿은 유형마다 고른 교대를 합친다', () => {
    expect(ids(shiftsForProcessTypes(plant, ['MACHINING', 'INSPECTION']))).toEqual([1, 2, 5]);
  });

  it('공정을 모르면 공장 교대 전부다', () => {
    expect(ids(shiftsForProcessTypes(plant, []))).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('planProcessIdsOf — 계획 공정은 MES 관리 공정만', () => {
  it('MES 관리가 꺼진 라우팅 공정은 뺀다', () => {
    expect(
      planProcessIdsOf([
        { processId: 13, mesManaged: true },
        { processId: 8, mesManaged: false },
      ]),
    ).toEqual([13]);
  });
});

describe('shiftOptionsKeeping — 저장된 교대는 선택지에서 사라지지 않는다', () => {
  const day = {
    id: 3,
    plantId: 1,
    code: 'S03',
    name: '조립 주간',
    startTime: '08:00:00',
    endTime: '20:00:00',
    crossesMidnight: false,
    processTypeCode: 'ASSEMBLY',
  };

  it('지금 값이 선택지에 없으면 끝에 이름으로 덧붙인다', () => {
    expect(shiftOptionsKeeping([day], '1', () => '사출 주간')).toEqual([
      { value: '3', label: '조립 주간' },
      { value: '1', label: '사출 주간' },
    ]);
    expect(shiftOptionsKeeping([day], '3', () => '')).toEqual([{ value: '3', label: '조립 주간' }]);
    expect(shiftOptionsKeeping([day], '', () => '')).toEqual([{ value: '3', label: '조립 주간' }]);
  });
});
