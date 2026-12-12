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
  it('대응표에 있는 유형에는 이동 링크가 선다', () => {
    renderRow(APPROVAL);

    expect(moveLink()).toBeInTheDocument();
  });

  it('누르면 그 건의 결재함으로 간다', async () => {
    const { user } = renderRow(APPROVAL);

    await user.click(moveLink());

    expect(screen.getByTestId('location')).toHaveTextContent('/approval/inbox?rq=7201');
  });

  it('이동 링크를 눌러도 읽음 처리가 일어나지 않는다', async () => {
    const { onRead, user } = renderRow(APPROVAL);

    await user.click(card());
    expect(onRead).toHaveBeenCalledTimes(1);

    await user.click(moveLink());

    expect(onRead).toHaveBeenCalledTimes(1);
  });
});

describe('NotificationRow — 이동 버튼이 서지 않는 갈래', () => {
  const expectNoMoveLink = (): void => {
    expect(card()).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByText(t.actions.targetActions.approval)).not.toBeInTheDocument();
  };

  it('도착지가 없는 계약 유형에는 서지 않는다', () => {
    renderRow({ targetTypeCode: 'LOT', targetId: 7201 });

    expectNoMoveLink();
  });

  it('모르는 코드에도 서지 않는다', () => {
    renderRow({ targetTypeCode: 'SYN-UNKNOWN' as never, targetId: 7201 });

    expectNoMoveLink();
  });

  it('번호가 없으면 서지 않는다', () => {
    renderRow({ targetTypeCode: 'APPROVAL_REQUEST' });

    expectNoMoveLink();
  });

  it('대상이 아예 없으면 서지 않는다', () => {
    renderRow();

    expectNoMoveLink();
  });

  it('링크가 없어도 제목은 그대로 보인다', () => {
    renderRow({ targetTypeCode: 'LOT', targetId: 7201 });

    expect(screen.getByText(TITLE)).toBeInTheDocument();
  });
});

describe('NotificationRow — 카드와 버튼은 형제다', () => {
  it('카드 안에 이동 링크가 들어가지 않는다', () => {
    renderRow(APPROVAL);

    expect(moveLink()).toBeInTheDocument();
    expect(card().querySelector('button, a, [role="button"]')).toBeNull();
  });

  it('링크가 카드의 형제로 같은 줄에 선다', () => {
    renderRow(APPROVAL);

    expect(card().parentElement).toBe(moveLink().parentElement);
  });

  it('카드 다음에 이동 링크가 온다', async () => {
    const { user } = renderRow(APPROVAL);

    await user.tab();
    expect(card()).toHaveFocus();

    await user.tab();
    expect(moveLink()).toHaveFocus();
  });
});

describe('NotificationRow — 되돌아올 수 있다', () => {
  it('이동한 뒤 뒤로가기 한 번에 알림센터로 돌아온다', async () => {
    const { user } = renderRow(APPROVAL);

    await user.click(moveLink());

    expect(screen.getByTestId('location')).toHaveTextContent('/approval/inbox?rq=7201');

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    expect(screen.getByTestId('location')).toHaveTextContent('/notification/center');
  });

  it('링크가 주소를 든다', () => {
    renderRow(APPROVAL);

    expect(moveLink()).toHaveAttribute('href', '/approval/inbox?rq=7201');
  });
});

describe('NotificationRow — 목록에 여럿일 때', () => {
  it('줄이 둘이면 링크 이름도 각자 자기 제목을 든다', () => {
    const rowOf = (notificationId: number, title: string) => {
      const view = toNotificationView(
        notificationFixture({ notificationId, ...APPROVAL, targetId: notificationId }),
      );

      return (
        <NotificationRow
          key={notificationId}
          view={view}
          title={title}
          isRead={false}
          isPending={false}
          onRead={() => undefined}
        />
      );
    };

    render(
      <MemoryRouter initialEntries={['/notification/center']}>
        {rowOf(7101, '생산 실행')}
        {rowOf(7102, '생산 마감')}
      </MemoryRouter>,
    );

    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(
      screen.getByRole('link', {
        name: t.actions.openTarget('생산 실행', t.actions.targetActions.approval),
      }),
    ).toHaveAttribute('href', '/approval/inbox?rq=7101');
    expect(
      screen.getByRole('link', {
        name: t.actions.openTarget('생산 마감', t.actions.targetActions.approval),
      }),
    ).toHaveAttribute('href', '/approval/inbox?rq=7102');
  });
});
