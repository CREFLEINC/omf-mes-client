import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { notificationFixture } from './fixtures';
import { NotificationCard } from './notification-card';
import { toNotificationView } from './types';

const renderCard = (
  overrides: Parameters<typeof notificationFixture>[0] = {},
  title = 'WORK_SESSION_STARTED',
  extra: Partial<{ isRead: boolean; isPending: boolean }> = {},
) => {
  const onRead = vi.fn();
  const view = toNotificationView(notificationFixture(overrides));

  render(
    <NotificationCard
      view={view}
      title={title}
      isRead={extra.isRead ?? view.read}
      isPending={extra.isPending ?? false}
      onRead={onRead}
    />,
  );

  return { onRead, user: userEvent.setup() };
};

describe('NotificationCard — 누름', () => {
  it('안 읽은 카드를 누르면 그 번호를 알린다', async () => {
    const { onRead, user } = renderCard();

    await user.click(screen.getByRole('button', { name: 'WORK_SESSION_STARTED' }));

    expect(onRead).toHaveBeenCalledWith(7101);
  });

  it('이미 읽은 카드를 눌러도 부르지 않는다', async () => {
    const { onRead, user } = renderCard({ read: true });

    const card = screen.getByRole('button', { name: 'WORK_SESSION_STARTED' });
    expect(card).toBeInTheDocument();

    await user.click(card);

    expect(onRead).not.toHaveBeenCalled();
  });

  it('나가는 중인 카드를 눌러도 부르지 않는다', async () => {
    const { onRead, user } = renderCard({}, 'WORK_SESSION_STARTED', { isPending: true });

    await user.click(screen.getByRole('button', { name: 'WORK_SESSION_STARTED' }));

    expect(onRead).not.toHaveBeenCalled();
  });
});
