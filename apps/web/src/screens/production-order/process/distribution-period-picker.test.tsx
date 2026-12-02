import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../../test/api-harness';
import { plantToday } from '../../../patterns/plant-time';
import { DistributionPeriodPicker } from './distribution-period-picker';

describe('분배 기간 선택', () => {
  it('지난 날짜 셀은 비활성이고 오늘은 선택할 수 있다', async () => {
    const today = plantToday();
    const previous = new Date(`${today}T00:00:00Z`);
    previous.setUTCDate(previous.getUTCDate() - 1);
    const yesterday = previous.toISOString().slice(0, 10);
    const user = userEvent.setup();
    renderWithProviders(
      <DistributionPeriodPicker
        label="분배 기간"
        value={[yesterday, today]}
        disabled={false}
        onChange={() => {}}
      />,
    );
    await user.click(screen.getByRole('button', { name: '분배 기간' }));
    const dialog = screen.getByRole('dialog', { name: '분배 기간' });
    expect(within(dialog).getByRole('button', { name: yesterday })).toBeDisabled();
    if (today.slice(0, 7) !== yesterday.slice(0, 7))
      await user.click(within(dialog).getByRole('button', { name: '다음 달' }));
    expect(within(dialog).getByRole('button', { name: today })).toBeEnabled();
  });
  it('오늘은 표시 월만 변경하고 기간을 적용하지 않는다', async () => {
    const change = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <DistributionPeriodPicker
        label="분배 기간"
        value={['2099-01-03', '2099-01-09']}
        disabled={false}
        onChange={change}
      />,
    );
    await user.click(screen.getByRole('button', { name: '분배 기간' }));
    const dialog = screen.getByRole('dialog', { name: '분배 기간' });
    await user.click(within(dialog).getByRole('button', { name: '오늘' }));
    expect(within(dialog).getByRole('button', { name: plantToday() })).toBeVisible();
    expect(dialog.querySelector('[aria-current="date"]')).toBeNull();
    expect(change).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(screen.getByRole('button', { name: '분배 기간' })).toHaveTextContent(
      '2099-01-03 ~ 2099-01-09',
    );
  });
  it('두 날짜를 선택해야 반영하고 시작일보다 앞 날짜를 누르면 그 날짜부터 시작일까지로 정한다(사용자 지시 2026-12-02)', async () => {
    const change = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <DistributionPeriodPicker
        label="분배 기간"
        value={['2099-01-03', '2099-01-09']}
        disabled={false}
        onChange={change}
      />,
    );
    await user.click(screen.getByRole('button', { name: '분배 기간' }));
    await user.click(screen.getByRole('button', { name: '2099-01-15' }));
    expect(change).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '2099-01-12' }));
    expect(change).toHaveBeenCalledExactlyOnceWith(['2099-01-12', '2099-01-15']);
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: '분배 기간' }));
    await user.click(screen.getByRole('button', { name: '2099-01-12' }));
    await user.click(screen.getByRole('button', { name: '2099-01-18' }));
    expect(change).toHaveBeenLastCalledWith(['2099-01-12', '2099-01-18']);
  });
});
