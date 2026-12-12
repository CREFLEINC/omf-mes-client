import type { components } from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';

export type Notification = components['schemas']['Notification'];

export interface NotificationView {
  notificationId: number;
  eventCode: string;
  message: string;
  occurredAt: string;
  occurredAtText: string;
  read: boolean;
  targetTypeCode: string | null;
  targetId: number | null;
}

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface SelectOption {
  value: string;
  label: string;
}

export type SelectItem = SelectOption | { label: string; options: SelectOption[] };

export interface NotificationListResult {
  items: NotificationView[];
  page: PageMeta;
}

export const formatOccurredAt = (value: string): string => formatPlantDateTime(value) ?? value;

export const toNotificationView = (source: Notification): NotificationView => ({
  notificationId: source.notificationId,
  eventCode: source.eventCode,
  message: source.message,
  occurredAt: source.occurredAt,
  occurredAtText: formatOccurredAt(source.occurredAt),
  read: source.read,
  targetTypeCode: source.targetTypeCode ?? null,
  targetId: source.targetId ?? null,
});
