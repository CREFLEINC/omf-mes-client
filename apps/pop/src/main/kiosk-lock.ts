
export interface KeyInput {
  type: string;
  key: string;
  control: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
}

const eq = (key: string, name: string): boolean => key.toLowerCase() === name.toLowerCase();

export function isMaintenanceExit(input: KeyInput): boolean {
  return (
    input.type === 'keyDown' &&
    eq(input.key, 'q') &&
    input.control &&
    input.alt &&
    input.shift &&
    !input.meta
  );
}

export function isBlockedKey(input: KeyInput): boolean {
  if (input.type !== 'keyDown') return false;
  if (isMaintenanceExit(input)) return false;

  if (eq(input.key, 'F4') && input.alt) return true;
  if (eq(input.key, 'w') && (input.control || input.meta)) return true;

  if (eq(input.key, 'F11')) return true;

  if (eq(input.key, 'Tab') && input.alt) return true;
  if (eq(input.key, 'Escape') && (input.alt || input.control)) return true;
  if (eq(input.key, 'Meta')) return true;

  if (input.key === ' ' && input.alt) return true;

  return false;
}

export function isAllowedNavigation(url: string, allowedOrigin: string): boolean {
  const origin = allowedOrigin.endsWith('/') ? allowedOrigin.slice(0, -1) : allowedOrigin;

  if (url === origin) return true;
  if (!url.startsWith(origin)) return false;

  return ['/', '?', '#'].includes(url.charAt(origin.length));
}

export function shouldLockKiosk({
  isDev,
  override,
}: {
  isDev: boolean;
  override?: string;
}): boolean {
  if (override === '1') return true;
  if (override === '0') return false;

  return !isDev;
}
