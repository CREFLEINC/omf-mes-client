import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FilterSelect, type FilterSelectProps } from './filter-select';

const t = messages.workOrderProgress.filters;

const LABEL = '라인';
const OPTION = { value: '7', label: 'SYN-LINE-A · 합성 라인' };

const renderSelect = (overrides: Partial<FilterSelectProps> = {}) => {
  const props: FilterSelectProps = {
    label: LABEL,
    options: [OPTION],
    value: '',
    disabled: false,
    onChange: vi.fn(),
    ...overrides,
  };

  return { ...props, ...render(<FilterSelect {...props} />), user: userEvent.setup() };
};

const box = (): HTMLElement => screen.getByRole('combobox', { name: LABEL });

const pick = async (
  user: ReturnType<typeof userEvent.setup>,
  optionLabel: string,
): Promise<void> => {
  await user.click(box());
  await user.click(await screen.findByRole('option', { name: optionLabel }));
};

describe('FilterSelect', () => {
  it('고른 값을 알린다', async () => {
    const { onChange, user } = renderSelect();

    await pick(user, OPTION.label);

    expect(onChange).toHaveBeenCalledWith('7');
  });

  it('⛔ 「전체」의 값은 비어 있다', async () => {
    const { onChange, user } = renderSelect({ value: '7' });

    await pick(user, t.all);

    expect(onChange).toHaveBeenCalledWith('');
  });
});
