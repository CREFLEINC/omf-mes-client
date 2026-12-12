export type AppVersion = { kind: 'release'; version: string } | { kind: 'dev' };

const RELEASE_TAG = /^(?:web-)?(v\d+\.\d+\.\d+)$/;

export const toAppVersion = (raw: unknown): AppVersion => {
  const match = typeof raw === 'string' ? RELEASE_TAG.exec(raw.trim()) : null;

  return match?.[1] === undefined ? { kind: 'dev' } : { kind: 'release', version: match[1] };
};

export const readAppVersion = (): AppVersion => toAppVersion(import.meta.env.VITE_APP_VERSION);
