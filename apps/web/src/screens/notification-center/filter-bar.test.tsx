import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { NotificationFilterBar } from './filter-bar';
import { DEFAULT_FILTERS, type NotificationFilters } from './filters';
import type { SelectOption } from './types';

const t = messages.notificationCenter;

const PERIOD = { from: '2026-08-01', to: '2026-08-07' };

const OPTIONS: SelectOption[] = [
  { value: '', label: t.filters.all },
  { value: 'WORK_SESSION_STARTED', label: '생산 실행' },
  { value: 'WORK_ORDER_CLOSED', label: '생산 마감' },
];

const renderBar = (filters: NotificationFilters = DEFAULT_FILTERS) => {
  const onChangePeriod = vi.fn();
  const onChangeFilters = vi.fn();

  render(
    <NotificationFilterBar
      period={PERIOD}
      filters={filters}
      eventOptions={OPTIONS}
      onChangePeriod={onChangePeriod}
      onChangeFilters={onChangeFilters}
    />,
  );

  return { onChangePeriod, onChangeFilters, user: userEvent.setup() };
};

describe('NotificationFilterBar', () => {
  it('「안 읽음만」을 끄면 그 사실만 알린다', async () => {
    const { onChangeFilters, user } = renderBar();

    await user.click(screen.getByRole('checkbox', { name: t.fields.unreadOnly }));

    expect(onChangeFilters).toHaveBeenCalledWith({ unreadOnly: false, eventCode: '' });
  });

  it('유형을 고르면 그 코드를 알린다 — 다른 조건은 그대로다', async () => {
    const { onChangeFilters, user } = renderBar({ unreadOnly: false, eventCode: '' });

    await user.click(screen.getByRole('combobox', { name: t.fields.eventCode }));
    await user.click(await screen.findByRole('option', { name: '생산 실행' }));

    expect(onChangeFilters).toHaveBeenCalledWith({
      unreadOnly: false,
      eventCode: 'WORK_SESSION_STARTED',
    });
  });

  it('「전체」로 되돌릴 수 있다', async () => {
    const { onChangeFilters, user } = renderBar({
      unreadOnly: true,
      eventCode: 'WORK_SESSION_STARTED',
    });

    await user.click(screen.getByRole('combobox', { name: t.fields.eventCode }));
    await user.click(await screen.findByRole('option', { name: t.filters.all }));

    expect(onChangeFilters).toHaveBeenCalledWith({ unreadOnly: true, eventCode: '' });
  });
});
