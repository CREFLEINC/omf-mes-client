import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { groupDefectCodes, withoutDefectCodes, type ProcessDefectCode } from './defect-draft';
import { DefectTypeSelect } from './defect-type-select';

const t = messages.productionResult.flow.defects;

const codeOf = (
  defectCodeId: number,
  defectName: string,
  parentDefectCodeId: number | null,
): ProcessDefectCode =>
  ({
    defectCodeId,
    defectCode: `D${String(defectCodeId)}`,
    defectName,
    parentDefectCodeId,
    isActive: true,
  }) as ProcessDefectCode;

const MAJORS = groupDefectCodes([
  codeOf(1, '외관', null),
  codeOf(2, '포장', null),
  codeOf(11, '긁힘', 1),
  codeOf(12, '라벨 얼룩', 1),
  codeOf(21, '라벨 불량', 2),
  codeOf(22, '수량 부족', 2),
]);

const optionNames = (): string[] =>
  screen.getAllByRole('option').map((option) => option.textContent ?? '');

const openPicker = async (props: Partial<Parameters<typeof DefectTypeSelect>[0]> = {}) => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<DefectTypeSelect label={t.type} majors={MAJORS} onChange={onChange} {...props} />);
  await user.click(screen.getByRole('combobox', { name: t.type }));
  return { user, onChange };
};

describe('DefectTypeSelect', () => {
  it('첫 분류의 유형만 펼치고 자판은 띄우지 않는다', async () => {
    await openPicker();
    expect(optionNames()).toEqual(['긁힘', '라벨 얼룩']);
    expect(
      screen.queryByRole('group', { name: messages.popUniform.textKeyboard.region }),
    ).toBeNull();
  });

  it('분류를 누르면 그 분류의 유형으로 바뀌고, 유형을 누르면 바로 골라진다', async () => {
    const { user, onChange } = await openPicker();
    const majors = screen.getByRole('group', { name: t.major });
    await user.click(within(majors).getByRole('button', { name: /포장/ }));
    expect(optionNames()).toEqual(['라벨 불량', '수량 부족']);

    await user.click(screen.getByRole('option', { name: '포장 › 수량 부족' }));
    expect(onChange).toHaveBeenCalledWith(22);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('검색은 모든 분류에서 찾고, 분류를 누르면 검색을 지운다', async () => {
    const { user } = await openPicker();
    await user.click(screen.getByRole('searchbox', { name: t.search }));
    await user.keyboard('라벨{Enter}');
    expect(optionNames()).toEqual(['외관 › 라벨 얼룩', '포장 › 라벨 불량']);

    await user.click(screen.getByRole('button', { name: /외관/ }));
    expect(optionNames()).toEqual(['긁힘', '라벨 얼룩']);
    expect(screen.getByRole('searchbox', { name: t.search })).toHaveValue('');
  });

  it('이미 고른 유형이 있으면 그 분류를 열어 표시한다', async () => {
    await openPicker({ value: 21 });
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('라벨 불량');
  });

  it('분류가 하나면 분류 목록을 보이지 않는다', async () => {
    await openPicker({ majors: MAJORS.slice(0, 1) });
    expect(screen.queryByRole('group', { name: t.major })).toBeNull();
    expect(optionNames()).toEqual(['긁힘', '라벨 얼룩']);
  });
});

describe('withoutDefectCodes', () => {
  it('화면에 있는 유형을 빼고, 남은 유형이 없는 분류도 뺀다', () => {
    const left = withoutDefectCodes(MAJORS, new Set([11, 21, 22]));
    expect(left.map((major) => [major.name, major.minors.length])).toEqual([['외관', 1]]);
  });
});
