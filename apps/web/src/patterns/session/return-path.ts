export const HOME_PATH = '/';

export const LOGIN_PATH = '/login';

export const PASSWORD_CHANGE_PATH = '/system/password-change';

export interface SessionRedirectState {
  from: string;
  userId?: number;
}

export const readReturnPath = (state: unknown): string | null => {
  if (typeof state !== 'object' || state === null) return null;

  const from: unknown = (state as { from?: unknown }).from;

  if (typeof from !== 'string') return null;
  if (!from.startsWith('/') || from.startsWith('//')) return null;
  if (from === LOGIN_PATH || from.startsWith(`${LOGIN_PATH}?`)) return null;

  return from;
};

const readReturnOwner = (state: unknown): number | null => {
  if (typeof state !== 'object' || state === null) return null;

  const userId: unknown = (state as { userId?: unknown }).userId;

  return typeof userId === 'number' ? userId : null;
};

export const resolveReturnPath = (state: unknown, signedInUserId: number): string => {
  const path = readReturnPath(state);

  if (path === null) return HOME_PATH;

  const owner = readReturnOwner(state);

  return owner === null || owner === signedInUserId ? path : HOME_PATH;
};

export const resolveSignedInPath = (
  state: unknown,
  session: { userId: number; mustChangePassword: boolean },
): string =>
  session.mustChangePassword ? PASSWORD_CHANGE_PATH : resolveReturnPath(state, session.userId);
