import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { StatusFilter, type StatusFilterProps } from './status-filter';

const t = messages.workOrderProgress.summary;

const LABELS: Record<string, string> = { SYN_PLAN: '편성', SYN_RUN: '진행', SYN_DONE: '완료' };

const renderFilter = (overrides: Partial<StatusFilterProps> = {}) => {
  const onSelect = vi.fn();
  render(
    <StatusFilter
      counts={{ SYN_RUN: 2, SYN_PLAN: 3, SYN_DONE: 0 }}
      labelOf={(code) => LABELS[code] ?? code}
      order={['SYN_PLAN', 'SYN_RUN', 'SYN_DONE']}
      selected=""
      total={5}
      onSelect={onSelect}
      {...overrides}
    />,
  );

  const group = screen.getByRole('radiogroup', { name: t.statusLabel });

  return {
    onSelect,
    user: userEvent.setup(),
    names: () =>
      within(group)
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent ?? ''),
    chip: (name: string) => within(group).getByRole('radio', { name }),
  };
};

describe('StatusFilter', () => {
  it('「전체」와 상태를 마스터 순서로, 이름과 건수로 놓는다', () => {
    const { names } = renderFilter();

    expect(names()).toEqual(['전체 5', '편성 3', '진행 2']);
  });

  it('0 건인 상태는 두지 않는다', () => {
    const { names } = renderFilter();

    expect(names()).not.toContain('완료 0');
  });

  it('⛔ 걸려 있는 상태는 0 건이어도 남긴다', () => {
    const { names, chip } = renderFilter({ selected: 'SYN_DONE' });

    expect(names()).toContain('완료 0');
    expect(chip('완료 0')).toBeChecked();
    expect(chip('전체 5')).not.toBeChecked();
  });

  it('고르지 않았으면 「전체」가 걸려 있다', () => {
    const { chip } = renderFilter();

    expect(chip('전체 5')).toBeChecked();
  });

  it('상태를 고르면 그 상태를, 「전체」를 고르면 빈 값을 알린다', async () => {
    const { onSelect, user, chip } = renderFilter({ selected: 'SYN_RUN' });

    await user.click(chip('편성 3'));
    expect(onSelect).toHaveBeenLastCalledWith('SYN_PLAN');

    await user.click(chip('전체 5'));
    expect(onSelect).toHaveBeenLastCalledWith('');
  });

  it('고른 상태를 다시 눌러도 조회를 다시 걸지 않는다', async () => {
    const { onSelect, user, chip } = renderFilter({ selected: 'SYN_RUN' });

    await user.click(chip('진행 2'));

    expect(onSelect).not.toHaveBeenCalled();
  });

  it('⛔ 마스터에 없는 상태 코드도 받은 그대로 선택지가 된다', () => {
    const { names } = renderFilter({ counts: { SYN_RUN: 2, SYN_NEW: 1 }, total: 3 });

    expect(names()).toEqual(['전체 3', '진행 2', 'SYN_NEW 1']);
  });

  it('건수를 아직 못 받았으면 수 없이 「전체」와 걸린 상태만 둔다', () => {
    const { names } = renderFilter({ counts: undefined, total: undefined, selected: 'SYN_RUN' });

    expect(names()).toEqual(['전체', '진행']);
  });
});
