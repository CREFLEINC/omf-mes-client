const STORAGE_KEY = 'omf.pop.home.shortcuts';

export const MAX_SHORTCUTS = 6;

export const DEFAULT_SHORTCUT_PATHS: readonly string[] = [
  '/pop/work-start',
  '/pop/work-history',
  '/pop/material-defect',
  '/pop/rework-results',
];

export const DEFAULT_WAREHOUSE_SHORTCUT_PATHS: readonly string[] = [
  '/pop/material-lot-label',
  '/pop/goods-issue-qr',
  '/pop/material-return',
  '/pop/stock',
  '/pop/location-label',
  '/pop/label-history',
  '/pop/shipment-complete',
  '/pop/oqc-inspection',
  '/pop/product-lot-split',
  '/pop/direct-lot-label',
  '/pop/shipment-history',
  '/pop/inspection-history',
];

export const readShortcutPaths = (): string[] | null => {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!Array.isArray(raw)) return null;
    return raw.filter((path): path is string => typeof path === 'string').slice(0, MAX_SHORTCUTS);
  } catch {
    return null;
  }
};

export const writeShortcutPaths = (paths: readonly string[] | null): void => {
  try {
    if (paths === null) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(paths));
  } catch {}
};
