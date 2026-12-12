import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { notificationFixture } from './fixtures';
import { NotificationCard, describeMessage, titleIdOf } from './notification-card';
import { toNotificationView } from './types';

const t = messages.notificationCenter;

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

const chipClassFor = (status: 'idle' | 'info'): string => {
  const { container, unmount } = render(
    <Chip size="sm" status={status}>
      기준
    </Chip>,
  );
  const className = container.querySelector('span')?.className ?? '';
  unmount();

  return className;
};

const chipRootOf = (label: string): HTMLElement | null => screen.getByText(label).parentElement;

describe('describeMessage', () => {
  it('내용이 있으면 원문을 그대로 낸다', () => {
    expect(describeMessage('합성 알림 문구 가입니다.')).toBe('합성 알림 문구 가입니다.');
  });

  it('빈 문구는 공용 안내로 낙하한다', () => {
    expect(describeMessage('')).toBe(t.card.emptyMessage);
  });

  it('공백뿐인 문구도 낙하한다 — 다듬은 뒤에 판정해야 걸린다', () => {
    expect(describeMessage('   ')).toBe(t.card.emptyMessage);
    expect(describeMessage('\n\t ')).toBe(t.card.emptyMessage);
  });

  it('앞뒤 공백이 있는 문구는 다듬지 않고 낸다 — 서버가 준 것과 보이는 것이 갈리면 안 된다', () => {
    expect(describeMessage('  합성 문구  ')).toBe('  합성 문구  ');
  });
});

describe('NotificationCard', () => {
  it('제목 · 발생 시각 · 본문을 그린다', () => {
    renderCard();

    expect(screen.getByText('WORK_SESSION_STARTED')).toBeInTheDocument();
    expect(screen.getByText('2026-08-17 12:05')).toBeInTheDocument();
    expect(screen.getByText('합성 알림 문구 가입니다.')).toBeInTheDocument();
  });

  it('제목이 푼 이름이면 코드 대신 그 이름이 선다', () => {
    renderCard({}, '생산 실행');

    expect(screen.getByText('생산 실행')).toBeInTheDocument();
    expect(screen.queryByText('WORK_SESSION_STARTED')).not.toBeInTheDocument();
  });

  it('시각에 원문을 함께 둔다 — 표기 조각만으로는 언제인지 되짚을 수 없다', () => {
    renderCard();

    expect(screen.getByText('2026-08-17 12:05')).toHaveAttribute(
      'dateTime',
      '2026-08-17T14:05:00+09:00',
    );
  });

  it('안 읽은 알림과 읽은 알림의 표시가 갈린다', () => {
    renderCard();

    expect(screen.getByText(t.card.unread)).toBeInTheDocument();
    expect(screen.queryByText(t.card.read)).not.toBeInTheDocument();
  });

  it('서버가 아직 안 읽음이라 해도 화면 판정이 읽음이면 읽음으로 보인다', () => {
    renderCard({ read: false }, 'WORK_SESSION_STARTED', { isRead: true });

    expect(screen.getByText(t.card.read)).toBeInTheDocument();
    expect(screen.queryByText(t.card.unread)).not.toBeInTheDocument();
  });

  it('안 읽은 알림이 강조 등급으로 선다', () => {
    renderCard();

    expect(chipRootOf(t.card.unread)?.className).toBe(chipClassFor('info'));
  });

  it('읽은 알림은 약한 등급으로 선다 — 강조는 안 읽은 쪽의 몫이다', () => {
    renderCard({ read: true });

    expect(chipRootOf(t.card.read)?.className).toBe(chipClassFor('idle'));
  });

  it('본문이 공백뿐이면 빈 자리 대신 안내가 선다', () => {
    renderCard({ message: '   ' });

    expect(screen.getByText(t.card.emptyMessage)).toBeInTheDocument();
  });

  it('카드가 자기 제목을 이름으로 든다', () => {
    renderCard();

    expect(screen.getByRole('button', { name: 'WORK_SESSION_STARTED' })).toBeInTheDocument();
  });

  it('카드가 제목을 aria-labelledby로 가리킨다 — 이름을 직접 박지 않는다', () => {
    renderCard();

    const card = screen.getByRole('button', { name: 'WORK_SESSION_STARTED' });

    expect(card).toHaveAttribute('aria-labelledby', titleIdOf(7101));
    expect(card).not.toHaveAttribute('aria-label');
  });

  it('제목이 이름으로 풀리면 카드의 접근성 이름도 그 이름이다', () => {
    renderCard({}, '생산 실행');

    expect(screen.getByRole('button', { name: '생산 실행' })).toBeInTheDocument();
  });

  it('카드가 둘이면 각자 자기 제목을 가리킨다 — 상수 id면 둘 다 앞 카드를 가리킨다', () => {
    render(
      <>
        <NotificationCard
          view={toNotificationView(notificationFixture())}
          title="WORK_SESSION_STARTED"
          isRead={false}
          isPending={false}
          onRead={() => undefined}
        />
        <NotificationCard
          view={toNotificationView(
            notificationFixture({ notificationId: 7102, eventCode: 'WORK_ORDER_CLOSED' }),
          )}
          title="WORK_ORDER_CLOSED"
          isRead={false}
          isPending={false}
          onRead={() => undefined}
        />
      </>,
    );

    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'WORK_SESSION_STARTED' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'WORK_ORDER_CLOSED' })).toBeInTheDocument();
  });

  it('제목 id가 알림 번호로 격리된다', () => {
    expect(titleIdOf(7101)).not.toBe(titleIdOf(7102));
  });
});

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

  it('읽은 카드도 버튼으로 남는다', () => {
    renderCard({ read: true });

    expect(screen.getByRole('button', { name: 'WORK_SESSION_STARTED' })).toBeInTheDocument();
  });

  it('나가는 중인 카드는 잠긴다', () => {
    renderCard({}, 'WORK_SESSION_STARTED', { isPending: true });

    expect(screen.getByRole('button', { name: 'WORK_SESSION_STARTED' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('나가는 중인 카드를 눌러도 부르지 않는다', async () => {
    const { onRead, user } = renderCard({}, 'WORK_SESSION_STARTED', { isPending: true });

    await user.click(screen.getByRole('button', { name: 'WORK_SESSION_STARTED' }));

    expect(onRead).not.toHaveBeenCalled();
  });

  it('카드 안에 다른 대화형 요소가 없다', () => {
    const { container } = render(
      <NotificationCard
        view={toNotificationView(notificationFixture())}
        title="WORK_SESSION_STARTED"
        isRead={false}
        isPending={false}
        onRead={() => undefined}
      />,
    );

    const card = screen.getByRole('button', { name: 'WORK_SESSION_STARTED' });

    expect(card.querySelector('button, a, [role="button"]')).toBeNull();
    expect(container.querySelector('button button')).toBeNull();
  });
});
