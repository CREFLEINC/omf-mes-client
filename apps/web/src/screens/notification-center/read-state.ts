import type { NotificationView } from './types';

export interface ReadState {
  ids: ReadonlySet<number>;
}

export const EMPTY_READ_STATE: ReadState = { ids: new Set<number>() };

export const withRead = (state: ReadState, notificationId: number): ReadState => {
  if (state.ids.has(notificationId)) return state;

  const ids = new Set(state.ids);
  ids.add(notificationId);

  return { ids };
};

export const isRead = (view: NotificationView, state: ReadState): boolean =>
  view.read || state.ids.has(view.notificationId);
