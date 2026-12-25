import { NAV_GROUPS, NAV_LEAD, navEntryPaths, type NavEntry } from './nav-tree';

export interface OpenScreen {
  key: string;
  href: string;
}

const STORAGE_KEY = 'omf-mes:open-screens';

export const SCREEN_ENTRIES: readonly NavEntry[] = [
  NAV_LEAD,
  ...NAV_GROUPS.flatMap((group) => group.items),
];

const entryPaths = (entry: NavEntry): string[] => [
  ...navEntryPaths(entry),
  ...(entry.alsoFor ?? []),
  ...(entry.tabs ?? []).flatMap((tab) => tab.alsoFor ?? []),
];

const isUnder = (pathname: string, path: string): boolean =>
  pathname === path || pathname.startsWith(`${path}/`);

export const screenEntryOf = (pathname: string): NavEntry | null =>
  SCREEN_ENTRIES.find((entry) => entryPaths(entry).some((path) => isUnder(pathname, path))) ?? null;

export const screenEntryByKey = (key: string): NavEntry | null =>
  SCREEN_ENTRIES.find((entry) => entry.to === key) ?? null;

export const withOpenScreen = (
  screens: readonly OpenScreen[],
  key: string,
  href: string,
): readonly OpenScreen[] => {
  const found = screens.find((screen) => screen.key === key);
  if (found === undefined) return [...screens, { key, href }];
  if (found.href === href) return screens;

  return screens.map((screen) => (screen.key === key ? { key, href } : screen));
};

export interface CloseResult {
  screens: readonly OpenScreen[];
  nextHref: string | null;
}

export const closeOpenScreen = (
  screens: readonly OpenScreen[],
  key: string,
  activeKey: string | null,
): CloseResult => {
  const index = screens.findIndex((screen) => screen.key === key);
  if (index === -1) return { screens, nextHref: null };
  const rest = screens.filter((screen) => screen.key !== key);
  if (key !== activeKey) return { screens: rest, nextHref: null };
  const next = rest[index] ?? rest[index - 1];

  return next === undefined ? { screens, nextHref: null } : { screens: rest, nextHref: next.href };
};

export const closeOtherScreens = (
  screens: readonly OpenScreen[],
  activeKey: string | null,
): readonly OpenScreen[] => screens.filter((screen) => screen.key === activeKey);

export const canCloseScreen = (
  screens: readonly OpenScreen[],
  key: string,
  activeKey: string | null,
): boolean => key !== activeKey || screens.length > 1;

const isOpenScreen = (value: unknown): value is OpenScreen => {
  if (typeof value !== 'object' || value === null) return false;
  const { key, href } = value as { key?: unknown; href?: unknown };

  return (
    typeof key === 'string' &&
    typeof href === 'string' &&
    href.startsWith('/') &&
    !href.startsWith('//') &&
    screenEntryByKey(key) !== null &&
    screenEntryOf(href.split('?')[0] ?? href)?.to === key
  );
};

export const parseOpenScreens = (raw: string | null, userId: number): readonly OpenScreen[] => {
  if (raw === null) return [];
  try {
    const stored: unknown = JSON.parse(raw);
    if (typeof stored !== 'object' || stored === null) return [];
    const { userId: owner, screens } = stored as { userId?: unknown; screens?: unknown };
    if (owner !== userId || !Array.isArray(screens)) return [];
    const seen = new Set<string>();

    return screens.filter((screen): screen is OpenScreen => {
      if (!isOpenScreen(screen) || seen.has(screen.key)) return false;
      seen.add(screen.key);
      return true;
    });
  } catch {
    return [];
  }
};

export const readOpenScreens = (userId: number): readonly OpenScreen[] => {
  try {
    return parseOpenScreens(window.sessionStorage.getItem(STORAGE_KEY), userId);
  } catch {
    return [];
  }
};

export const writeOpenScreens = (userId: number, screens: readonly OpenScreen[]): void => {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ userId, screens }));
  } catch {
    return;
  }
};
