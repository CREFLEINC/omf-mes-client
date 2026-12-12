export type LoginOutcome =
  | { kind: 'credentials' }
  | { kind: 'server'; cause?: unknown };

const CREDENTIALS_REJECTED = 401;

export const toLoginOutcome = (status: number): LoginOutcome => {
  if (status === CREDENTIALS_REJECTED) return { kind: 'credentials' };

  return { kind: 'server' };
};
