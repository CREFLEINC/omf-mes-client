import { PAGE_SIZES, type PageSize } from '../../patterns/page-nav';
import { PERIOD_URL_KEYS, type NotificationPeriod } from './period';

const ON = '1';
const OFF = '0';

export const DEFAULT_UNREAD_ONLY = true;

export const URL_KEYS = {
  ...PERIOD_URL_KEYS,
  unreadOnly: 'unread',
  eventCode: 'ev',
  page: 'page',
  size: 'size',
} as const;

export interface NotificationFilters {
  unreadOnly: boolean;
  eventCode: string;
}

export const DEFAULT_FILTERS: NotificationFilters = {
  unreadOnly: DEFAULT_UNREAD_ONLY,
  eventCode: '',
};

const readUnreadOnly = (raw: string | null): boolean => {
  if (raw === ON) return true;
  if (raw === OFF) return false;

  return DEFAULT_UNREAD_ONLY;
};

const normalizeText = (raw: string): string => raw.trim();

export const readFilters = (params: URLSearchParams): NotificationFilters => ({
  unreadOnly: readUnreadOnly(params.get(URL_KEYS.unreadOnly)),
  eventCode: normalizeText(params.get(URL_KEYS.eventCode) ?? ''),
});

const NON_NEGATIVE_INTEGER = /^\d+$/;

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(URL_KEYS.page) ?? '';

  if (!NON_NEGATIVE_INTEGER.test(raw)) return 1;

  const page = Number(raw);

  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
};

export const readSize = (params: URLSearchParams): PageSize | null => {
  const size = Number(params.get(URL_KEYS.size) ?? '');

  return PAGE_SIZES.find((option) => option === size) ?? null;
};

export const toSearchParams = (
  period: NotificationPeriod,
  filters: NotificationFilters,
  page: number,
  size: PageSize | null = null,
): URLSearchParams => {
  const next = new URLSearchParams({
    [URL_KEYS.from]: period.from,
    [URL_KEYS.to]: period.to,
  });

  if (filters.unreadOnly !== DEFAULT_UNREAD_ONLY) {
    next.set(URL_KEYS.unreadOnly, filters.unreadOnly ? ON : OFF);
  }

  const eventCode = normalizeText(filters.eventCode);
  if (eventCode !== '') next.set(URL_KEYS.eventCode, eventCode);

  if (page > 1) next.set(URL_KEYS.page, String(page));
  if (size !== null) next.set(URL_KEYS.size, String(size));

  return next;
};

export const withPeriod = (
  params: URLSearchParams,
  period: NotificationPeriod,
): URLSearchParams => {
  const next = new URLSearchParams(params);

  next.set(URL_KEYS.from, period.from);
  next.set(URL_KEYS.to, period.to);

  return next;
};

export interface NotificationFilterQuery {
  unreadOnly?: true;
  eventCode?: string;
}

export const toFilterQuery = (filters: NotificationFilters): NotificationFilterQuery => {
  const eventCode = normalizeText(filters.eventCode);

  return {
    ...(filters.unreadOnly ? { unreadOnly: true as const } : {}),
    ...(eventCode === '' ? {} : { eventCode }),
  };
};
