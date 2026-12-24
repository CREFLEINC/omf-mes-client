import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { groupDefectCodes, type ProcessDefectCode } from './defect-draft';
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
  it('분류를 누르면 그 분류의 유형으로 바뀌고, 유형을 누르면 바로 골라진다', async () => {
    const { user, onChange } = await openPicker();
    const majors = screen.getByRole('group', { name: t.major });
    await user.click(within(majors).getByRole('button', { name: /포장/ }));
    expect(optionNames()).toEqual(['라벨 불량', '수량 부족']);

    await user.click(screen.getByRole('option', { name: '포장 › 수량 부족' }));
    expect(onChange).toHaveBeenCalledWith(22);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
