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
  it('라벨로 칸을 부를 수 있다 — 화면 읽기 도구가 무엇을 고르는지 들려준다', () => {
    renderSelect();

    expect(box()).toBeInTheDocument();
  });

  it('고른 값을 알린다', async () => {
    const { onChange, user } = renderSelect();

    await pick(user, OPTION.label);

    expect(onChange).toHaveBeenCalledWith('7');
  });

  /* ⛔ 「전체」의 값이 비어 있어야 조회 조건에서 빠진다 — 아니면 없는 값으로 걸러진다. */
  it('⛔ 「전체」의 값은 비어 있다', async () => {
    const { onChange, user } = renderSelect({ value: '7' });

    await pick(user, t.all);

    expect(onChange).toHaveBeenCalledWith('');
  });

  describe('고를 수 없을 때', () => {
    /* 감추지 않고 잠그기만 한다 — 칸 아래 안내문은 두지 않는다(사용자 지시 2026-11-29). */
    it('⛔ 감추지 않고 끈다', () => {
      renderSelect({ disabled: true, options: [] });

      expect(box()).toBeDisabled();
    });

    it('⛔ 칸 아래에 안내문을 달지 않는다', () => {
      const { container } = renderSelect({ disabled: true, options: [] });

      expect(container.querySelector('.field-note')).toBeNull();
      expect(box()).not.toHaveAccessibleDescription();
    });

    it('끄지 않으면 켜 둔다', () => {
      renderSelect();

      expect(box()).toBeEnabled();
    });
  });
});
