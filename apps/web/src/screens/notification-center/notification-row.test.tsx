import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { notificationFixture } from './fixtures';
import { NotificationRow } from './notification-row';
import { toNotificationView } from './types';

const t = messages.notificationCenter;

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
};

const BackProbe = () => {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => {
        void navigate(-1);
      }}
    >
      뒤로
    </button>
  );
};

const APPROVAL = { targetTypeCode: 'APPROVAL_REQUEST', targetId: 7201 } as const;

const TITLE = '생산 실행';

const renderRow = (overrides: Parameters<typeof notificationFixture>[0] = {}, title = TITLE) => {
  const onRead = vi.fn();
  const view = toNotificationView(notificationFixture(overrides));

  render(
    <MemoryRouter initialEntries={['/notification/center']}>
      <NotificationRow
        view={view}
        title={title}
        isRead={view.read}
        isPending={false}
        onRead={onRead}
      />
      <LocationProbe />
      <BackProbe />
    </MemoryRouter>,
  );

  return { onRead, user: userEvent.setup() };
};

const card = () => screen.getByRole('button', { name: TITLE });

const moveLink = () =>
  screen.getByRole('link', { name: t.actions.openTarget(TITLE, t.actions.targetActions.approval) });

describe('NotificationRow — 이동 버튼이 서는 갈래', () => {
  it('이동 링크를 눌러도 읽음 처리가 일어나지 않는다', async () => {
    const { onRead, user } = renderRow(APPROVAL);

    await user.click(card());
    expect(onRead).toHaveBeenCalledTimes(1);

    await user.click(moveLink());

    expect(onRead).toHaveBeenCalledTimes(1);
  });
});
