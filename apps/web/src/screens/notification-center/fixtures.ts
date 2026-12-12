import type { components } from '@omf-mes/api-client';

import type { Notification, PageMeta } from './types';

type NotificationEvent = components['schemas']['NotificationEvent'];

const BASE_NOTIFICATION: Notification = {
  notificationId: 7101,
  eventCode: 'WORK_SESSION_STARTED',
  message: '합성 알림 문구 가입니다.',
  occurredAt: '2026-08-17T14:05:00+09:00',
  read: false,
  openable: false,
};

export const notificationFixture = (overrides: Partial<Notification> = {}): Notification => ({
  ...BASE_NOTIFICATION,
  ...overrides,
});

export const notificationFixtures: Notification[] = [
  notificationFixture(),
  notificationFixture({
    notificationId: 7102,
    eventCode: 'WORK_ORDER_CLOSED',
    message: '합성 알림 문구 나입니다.',
    occurredAt: '2026-08-16T09:30:00+09:00',
    read: true,
    targetTypeCode: 'LOT',
    targetId: 7201,
  }),
  notificationFixture({
    notificationId: 7103,
    eventCode: 'EQUIPMENT_BREAKDOWN_OCCURRED',
    message: '   ',
    occurredAt: '2026-08-15T23:45:00+09:00',
    read: false,
  }),
];

export const notificationListBody = (
  items: Notification[] = notificationFixtures,
  page: Partial<PageMeta> = {},
): { items: Notification[]; page: PageMeta } => ({
  items,
  page: { page: 1, size: 50, total: items.length, ...page },
});

export const notificationEventFixtures: NotificationEvent[] = [
  { eventCode: 'WORK_SESSION_STARTED', eventName: '생산 실행', recipientMode: 'CONFIGURED' },
  { eventCode: 'WORK_ORDER_CLOSED', eventName: '생산 마감', recipientMode: 'CONFIGURED' },
  { eventCode: 'APPROVAL_ACTION_REQUIRED', eventName: '   ', recipientMode: 'APPROVER' },
];

export const notificationEventListBody = (
  items: NotificationEvent[] = notificationEventFixtures,
): { items: NotificationEvent[] } => ({ items });
