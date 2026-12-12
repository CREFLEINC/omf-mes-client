import type { components } from '@omf-mes/api-client';

export type IntegrationMessageRow = components['schemas']['IntegrationMessage'];
export type PageMeta = components['schemas']['PageMeta'];

export type BatchResult = components['schemas']['BatchResult'];

export type MessageDetailView = IntegrationMessageRow;

export interface MessageListResult {
  items: IntegrationMessageRow[];
  page: PageMeta;
}
