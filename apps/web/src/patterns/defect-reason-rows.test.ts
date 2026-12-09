import { describe, expect, it } from 'vitest';

import { groupDefectCodes, groupPlanDefectCodes } from './defect-code-groups';
import {
  hasIncompleteDefectRow,
  sameDefectRows,
  toDefectInputs,
  toDefectRows,
  type DefectRowDraft,
} from './defect-reason-rows';

const row = (patch: Partial<DefectRowDraft>): DefectRowDraft => ({
  key: 'k',
  defectCodeId: '',
  qty: '',
  description: '',
  ...patch,
});

describe('불합격 사유 줄', () => {
  it('빈 줄은 빼고 코드 · 수량이 찬 줄만 싣는다 · 내용은 있을 때만', () => {
    expect(
      toDefectInputs([
        row({ defectCodeId: '101', qty: '2', description: ' 윗면 ' }),
        row({ defectCodeId: '102', qty: '1' }),
        row({}),
      ]),
    ).toEqual([
      { defectCodeId: 101, defectQty: 2, defectDescription: '윗면' },
      { defectCodeId: 102, defectQty: 1 },
    ]);
  });

  it('코드나 수량 하나만 적은 줄 · 수량 0 은 덜 찬 줄이다', () => {
    expect(hasIncompleteDefectRow([row({ defectCodeId: '101' })])).toBe(true);
    expect(hasIncompleteDefectRow([row({ qty: '3' })])).toBe(true);
    expect(hasIncompleteDefectRow([row({ defectCodeId: '101', qty: '0' })])).toBe(true);
    expect(hasIncompleteDefectRow([row({}), row({ defectCodeId: '101', qty: '1' })])).toBe(false);
  });

  it('저장된 기록을 줄로 되살리면 같은 값으로 본다', () => {
    const stored = [{ defectCodeId: 101, defectQty: 2, defectDescription: '윗면' }];
    const rows = toDefectRows(stored);
    expect(toDefectInputs(rows)).toEqual(stored);
    expect(sameDefectRows(rows, toDefectRows(stored))).toBe(true);
    expect(sameDefectRows(rows, [])).toBe(false);
  });
});

describe('불량코드 대분류 묶음', () => {
  it('마스터는 사용 중인 상세만 대분류 아래 코드 순으로 묶고 빈 대분류는 뺀다', () => {
    const groups = groupDefectCodes([
      {
        defectCodeId: 2,
        defectCode: 'MLD',
        defectName: '성형',
        parentDefectCodeId: null,
        isActive: true,
      },
      {
        defectCodeId: 1,
        defectCode: 'APP',
        defectName: '외관',
        parentDefectCodeId: null,
        isActive: true,
      },
      {
        defectCodeId: 12,
        defectCode: 'APP-02',
        defectName: '얼룩',
        parentDefectCodeId: 1,
        isActive: true,
      },
      {
        defectCodeId: 11,
        defectCode: 'APP-01',
        defectName: '스크래치',
        parentDefectCodeId: 1,
        isActive: true,
      },
      {
        defectCodeId: 21,
        defectCode: 'MLD-01',
        defectName: '미성형',
        parentDefectCodeId: 2,
        isActive: false,
      },
    ] as never);
    expect(groups.map((group) => [group.code, group.children.map((child) => child.code)])).toEqual([
      ['APP', ['APP-01', 'APP-02']],
    ]);
  });

  it('검사 기준 목록은 결과 입력에서 사용 중인 것만 남긴다', () => {
    const codes = [
      {
        defectCodeId: 11,
        defectCode: 'APP-01',
        defectName: '스크래치',
        parentDefectCodeId: 1,
        parentDefectCode: 'APP',
        parentDefectName: '외관',
        isActive: true,
      },
      {
        defectCodeId: 12,
        defectCode: 'APP-02',
        defectName: '얼룩',
        parentDefectCodeId: 1,
        parentDefectCode: 'APP',
        parentDefectName: '외관',
        isActive: false,
      },
    ];
    expect(groupPlanDefectCodes(codes, true)[0]?.children.map((child) => child.id)).toEqual([11]);
    expect(groupPlanDefectCodes(codes, false)[0]?.children).toHaveLength(2);
  });
});
