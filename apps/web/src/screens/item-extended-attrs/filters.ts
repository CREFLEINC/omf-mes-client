import { DEFAULT_TAB_ID, TAB_KEY, type ItemExtendedAttrsTabId } from './tabs';
import type { IqcFilter, ItemFilters } from './types';

export const PRODUCTION_WAREHOUSE_KEY = 'wh';

const URL_KEYS = {
  q: 'q',
  itemType: 'type',
  includeInactive: 'inactive',
  iqc: 'iqc',
  productionWarehouse: PRODUCTION_WAREHOUSE_KEY,
  page: 'page',
} as const;

export const ITEM_KEY = 'item';

const ON = '1';

const POSITIVE_INTEGER = /^\d+$/;

export const DEFAULT_ITEM_TYPE = '';

const ALL_TYPES = 'all';

export const UNASSIGNED_WAREHOUSE = 'none';

export const EMPTY_ITEM_FILTERS: ItemFilters = {
  q: '',
  itemType: DEFAULT_ITEM_TYPE,
  includeInactive: false,
  iqc: '',
  productionWarehouse: '',
};

const readIqc = (value: string | null): IqcFilter =>
  value === 'y' ? 'Y' : value === 'n' ? 'N' : '';

const readProductionWarehouse = (value: string | null): string =>
  value !== null && (value === UNASSIGNED_WAREHOUSE || POSITIVE_INTEGER.test(value)) ? value : '';

export const readItemFilters = (params: URLSearchParams): ItemFilters => {
  const itemType = params.get(URL_KEYS.itemType);
  return {
    q: params.get(URL_KEYS.q) ?? '',
    itemType: itemType === null || itemType === ALL_TYPES ? DEFAULT_ITEM_TYPE : itemType,
    includeInactive: params.get(URL_KEYS.includeInactive) === ON,
    iqc: readIqc(params.get(URL_KEYS.iqc)),
    productionWarehouse: readProductionWarehouse(params.get(URL_KEYS.productionWarehouse)),
  };
};

export const readPage = (params: URLSearchParams, key: string = URL_KEYS.page): number => {
  const raw = params.get(key) ?? '';

  return POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
};

export const readSelectedId = (params: URLSearchParams, key: string): number | null => {
  const raw = params.get(key) ?? '';

  return POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : null;
};

export const toSearchParams = (
  tabId: ItemExtendedAttrsTabId,
  filters: ItemFilters,
  page: number,
): URLSearchParams => {
  const next = new URLSearchParams();

  if (tabId !== DEFAULT_TAB_ID) next.set(TAB_KEY, tabId);
  if (filters.q !== '') next.set(URL_KEYS.q, filters.q);
  if (filters.itemType !== DEFAULT_ITEM_TYPE) next.set(URL_KEYS.itemType, filters.itemType);
  if (filters.includeInactive) next.set(URL_KEYS.includeInactive, ON);
  if (filters.iqc !== '') next.set(URL_KEYS.iqc, filters.iqc.toLowerCase());
  if (filters.productionWarehouse !== '') {
    next.set(URL_KEYS.productionWarehouse, filters.productionWarehouse);
  }
  if (page > 1) next.set(URL_KEYS.page, String(page));

  return next;
};

export interface ItemListQuery {
  q?: string;
  itemTypeCode?: string[];
  includeInactive?: boolean;
  inspectionRequired?: boolean;
  productionWarehouseId?: number;
  productionWarehouseUnassigned?: boolean;
  page?: number;
}

const productionWarehouseQuery = (
  value: string,
): Pick<ItemListQuery, 'productionWarehouseId' | 'productionWarehouseUnassigned'> => {
  if (value === '') return {};
  return value === UNASSIGNED_WAREHOUSE
    ? { productionWarehouseUnassigned: true }
    : { productionWarehouseId: Number(value) };
};

export const toItemListQuery = (filters: ItemFilters, page: number): ItemListQuery => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.itemType === '' ? {} : { itemTypeCode: [filters.itemType] }),
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  ...(filters.iqc === '' ? {} : { inspectionRequired: filters.iqc === 'Y' }),
  ...productionWarehouseQuery(filters.productionWarehouse),
  ...(page > 1 ? { page } : {}),
});

export const hasAnyFilter = (filters: ItemFilters): boolean =>
  filters.q !== '' ||
  filters.itemType !== DEFAULT_ITEM_TYPE ||
  filters.includeInactive ||
  filters.iqc !== '' ||
  filters.productionWarehouse !== '';
