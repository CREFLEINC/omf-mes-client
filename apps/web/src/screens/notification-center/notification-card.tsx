import { Card, Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { NotificationView } from './types';

const t = messages.notificationCenter;

export const titleIdOf = (notificationId: number): string =>
  `notification-title-${String(notificationId)}`;

export const describeMessage = (message: string): string =>
  message.trim() === '' ? t.card.emptyMessage : message;

export interface NotificationCardProps {
  view: NotificationView;
  title: string;
  isRead: boolean;
  isPending: boolean;
  onRead: (notificationId: number) => void;
}

export const NotificationCard = ({
  view,
  title,
  isRead,
  isPending,
  onRead,
}: NotificationCardProps) => {
  const titleId = titleIdOf(view.notificationId);

  return (
    <Card
      surface="default"
      bordered
      interactive
      disabled={isPending}
      aria-labelledby={titleId}
      onClick={() => {
        if (isRead) return;

        onRead(view.notificationId);
      }}
    >
      <Card.Header>
        <div className="notification-card-meta">
          <span id={titleId} className="notification-card-code">
            {title}
          </span>
          <Chip size="sm" status={isRead ? 'idle' : 'info'}>
            {isRead ? t.card.read : t.card.unread}
          </Chip>
          <time className="notification-card-time" dateTime={view.occurredAt}>
            {view.occurredAtText}
          </time>
        </div>
      </Card.Header>
      <Card.Body>{describeMessage(view.message)}</Card.Body>
    </Card>
  );
};
