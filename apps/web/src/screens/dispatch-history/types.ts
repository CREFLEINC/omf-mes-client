import type { components, paths } from '@omf-mes/api-client';

type Schemas = components['schemas'];

export type NotificationEvent = Schemas['NotificationEvent'];
export type Department = Schemas['Department'];
export type PageMeta = Schemas['PageMeta'];
export type DispatchPage = Schemas['NotificationDispatchPage'];
export type Dispatch = DispatchPage['items'][number];
export type DeliveryPage = Schemas['ZaloDeliveryPage'];
export type Delivery = DeliveryPage['items'][number];
export type DeliveryStatus = Delivery['status'];
export type DispatchQuery = paths['/app/notification-dispatches']['get']['parameters']['query'];
