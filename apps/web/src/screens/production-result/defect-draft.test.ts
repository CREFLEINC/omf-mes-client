import { describe, expect, it } from 'vitest';

import {
  areDefectRowsReady,
  checkDefectRows,
  defectLabelOf,
  defectNameParts,
  groupDefectCodes,
  presetDefectCodes,
  presetRowKey,
  sumDefectsByCode,
  toDefectInputs,
  withPresetLines,
  type ProcessDefectCode,
} from './defect-draft';

const code = (
  defectCodeId: number,
  defectName: string,
  parentDefectCodeId: number | null = null,
  extra: Partial<ProcessDefectCode> = {},
): ProcessDefectCode => ({
  defectCodeId,
  defectCode: `D${String(defectCodeId)}`,
  defectName,
  parentDefectCodeId,
  isActive: true,
  ...extra,
});

describe('groupDefectCodes', () => {
  it('상세를 대분류로 묶고, 상세 없는 대분류·비활성은 내지 않는다', () => {
    const majors = groupDefectCodes([
      code(1, '외관'),
      code(11, '긁힘', 1),
      code(12, '찍힘', 1, { isActive: false }),
      code(2, '치수'),
      /* 쓰지 않는 대분류도 상세가 있으면 머리 이름이 된다. */
      code(4, '포장', null, { isActive: false }),
      code(41, '오염', 4),
      /* 대분류 줄 없이 상세만 오면 상세에 실린 대분류 이름을 쓴다. */
      code(31, '미성형', 3, { parentDefectName: '성형' }),
    ]);

    expect(
      majors.map((major) => [major.name, major.minors.map((minor) => minor.defectName)]),
    ).toEqual([
      ['외관', ['긁힘']],
      ['포장', ['오염']],
      ['성형', ['미성형']],
    ]);
    expect(defectLabelOf(majors, 31)).toBe('성형 › 미성형');
    expect(defectLabelOf(majors, 2)).toBeNull();
  });
});

describe('불량 줄 검사', () => {
  it('같은 유형은 뒤 줄을 막고, 수량은 0 보다 커야 하며, 다 찬 줄만 보낸다', () => {
    const rows = [
      { key: 'a', defectCodeId: 11, qty: '3' },
      { key: 'b', defectCodeId: 11, qty: '1' },
      { key: 'c', defectCodeId: 12, qty: '0' },
      { key: 'd', defectCodeId: null, qty: '' },
    ];
    const checks = checkDefectRows(rows);

    expect(checks.get('a')).toEqual({
      typeMissing: false,
      qtyMissing: false,
      duplicate: false,
      qtyInvalid: false,
      complete: true,
    });
    expect(checks.get('d')).toEqual(
      expect.objectContaining({ typeMissing: true, qtyMissing: true }),
    );
    expect(checks.get('b')?.duplicate).toBe(true);
    expect(checks.get('c')?.qtyInvalid).toBe(true);
    expect(checks.get('d')?.complete).toBe(false);
    expect(areDefectRowsReady(rows)).toBe(false);
    expect(areDefectRowsReady([])).toBe(true);
    expect(toDefectInputs([{ key: 'a', defectCodeId: 11, qty: '3' }])).toEqual([
      { defectCodeId: 11, qty: 3 },
    ]);
  });
});

describe('미리 펼친 불량 유형', () => {
  const majors = groupDefectCodes([
    code(1, '외관'),
    ...[11, 12, 13, 14].map((id) => code(id, `외관${String(id)}`, 1)),
    code(2, '치수'),
    ...[21, 22, 23].map((id) => code(id, `치수${String(id)}`, 2)),
  ]);

  it('대분류 차례 그대로 앞에서 여섯 상세를 고른다', () => {
    expect(presetDefectCodes(majors).map((c) => c.defectCodeId)).toEqual([11, 12, 13, 14, 21, 22]);
  });

  it('수량을 넣기 전에도 줄이 서고, 넣은 줄은 그 값을 쓰며, 더한 줄은 뒤에 붙는다', () => {
    const presets = presetDefectCodes(majors);
    const lines = withPresetLines(presets, [
      { key: 'defect-1', defectCodeId: 23, qty: '2' },
      { key: presetRowKey(12), defectCodeId: 12, qty: '3' },
    ]);

    expect(lines.map((line) => [line.defectCodeId, line.qty, line.preset])).toEqual([
      [11, '', true],
      [12, '3', true],
      [13, '', true],
      [14, '', true],
      [21, '', true],
      [22, '', true],
      [23, '2', false],
    ]);
    expect(lines[0]?.key).toBe(presetRowKey(11));
  });

  it('수량이 빈 줄은 보내지 않는다', () => {
    const lines = withPresetLines(presetDefectCodes(majors), [
      { key: presetRowKey(11), defectCodeId: 11, qty: '1' },
    ]);
    expect(toDefectInputs(lines)).toEqual([{ defectCodeId: 11, qty: 1 }]);
  });

  it('이름을 대분류와 상세로 나눈다', () => {
    expect(defectNameParts(majors, 21)).toEqual({ major: '치수', minor: '치수21' });
    expect(defectNameParts(majors, 99)).toEqual({ major: null, minor: null });
  });
});

describe('sumDefectsByCode', () => {
  it('실적마다 실린 불량을 유형별로 더한다', () => {
    const totals = sumDefectsByCode([
      {
        defects: [
          { defectCodeId: 11, qty: 2 },
          { defectCodeId: 12, qty: 1 },
        ],
      },
      { defects: [{ defectCodeId: 11, qty: 3 }] },
      {},
    ]);
    expect([...totals]).toEqual([
      [11, 5],
      [12, 1],
    ]);
  });
});
