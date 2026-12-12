import { messages } from '@omf-mes/i18n';

import { progressLabel } from './status-options';

import type { PeriodInput } from './period';
import type { SortKey } from './sort';
import { SHIPMENT_PROGRESS_CODES } from './status-options';
import { ERP_CHIP_VALUES, type ErpChipValue, type ShipmentProgressCode } from './types';

const t = messages.shipmentSchedule;

export interface ShipmentFilters {
  customer: string;
  shipToPartner: string;
  progress: ShipmentProgressCode | '';
  inspection: string;
  q: string;
  ready: '' | 'true';
  replaced: '' | 'true';
  businessUnit: string;
  erp: ErpChipValue | '';
}

export const EMPTY_FILTERS: ShipmentFilters = {
  customer: '',
  shipToPartner: '',
  progress: '',
  inspection: '',
  q: '',
  ready: '',
  replaced: '',
  businessUnit: '',
  erp: '',
};

const URL_KEYS: Record<keyof ShipmentFilters, string> = {
  customer: 'customer',
  shipToPartner: 'shipToPartner',
  progress: 'progress',
  inspection: 'inspection',
  q: 'q',
  ready: 'ready',
  replaced: 'replaced',
  businessUnit: 'businessUnit',
  erp: 'erp',
};

const readErpFilter = (raw: string): ErpChipValue | '' =>
  ERP_CHIP_VALUES.some((value) => value === raw) ? (raw as ErpChipValue) : '';

const POSITIVE_INTEGER = /^\d+$/;

const readNumberFilter = (raw: string): string => (POSITIVE_INTEGER.test(raw) ? raw : '');

const readFlag = (raw: string): '' | 'true' => (raw === 'true' ? 'true' : '');

const readQuery = (raw: string): string => raw.trim();

const readInspectionFilter = (raw: string): string =>
  raw === 'true' || raw === 'false' ? raw : '';

const readProgressFilter = (raw: string): ShipmentProgressCode | '' =>
  SHIPMENT_PROGRESS_CODES.some((code) => code === raw) ? (raw as ShipmentProgressCode) : '';

export const readFilters = (params: URLSearchParams): ShipmentFilters => ({
  customer: readNumberFilter(params.get(URL_KEYS.customer) ?? ''),
  shipToPartner: readNumberFilter(params.get(URL_KEYS.shipToPartner) ?? ''),
  progress: readProgressFilter(params.get(URL_KEYS.progress) ?? ''),
  inspection: readInspectionFilter(params.get(URL_KEYS.inspection) ?? ''),
  q: readQuery(params.get(URL_KEYS.q) ?? ''),
  ready: readFlag(params.get(URL_KEYS.ready) ?? ''),
  replaced: readFlag(params.get(URL_KEYS.replaced) ?? ''),
  businessUnit: readNumberFilter(params.get(URL_KEYS.businessUnit) ?? ''),
  erp: readErpFilter(params.get(URL_KEYS.erp) ?? ''),
});

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get('page') ?? '';

  return POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
};

export const toSearchParams = (
  period: PeriodInput,
  filters: ShipmentFilters,
  sortKey: SortKey | null,
  page: number,
): URLSearchParams => {
  const next = new URLSearchParams();

  const entries: [string, string][] = [
    ['shipDateFrom', period.from],
    ['shipDateTo', period.to],
    [URL_KEYS.customer, readNumberFilter(filters.customer)],
    [URL_KEYS.shipToPartner, readNumberFilter(filters.shipToPartner)],
    [URL_KEYS.progress, filters.progress],
    [URL_KEYS.inspection, readInspectionFilter(filters.inspection)],
    [URL_KEYS.q, readQuery(filters.q)],
    [URL_KEYS.ready, readFlag(filters.ready)],
    [URL_KEYS.replaced, readFlag(filters.replaced)],
    [URL_KEYS.businessUnit, readNumberFilter(filters.businessUnit)],
    [URL_KEYS.erp, readErpFilter(filters.erp)],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (page > 1) next.set('page', String(page));
  if (sortKey !== null) next.set('sort', sortKey);

  return next;
};

export interface ShipmentFilterQuery {
  customerId?: number;
  shipToPartnerId?: number;
  shipmentProgressCode?: ShipmentProgressCode;
  shippingInspectionRequired?: boolean;
  q?: string;
  completionReadyOnly?: boolean;
  hasReplacement?: boolean;
  businessUnitId?: number;
  erpSendStatus?: ErpChipValue;
}

export const toFilterQuery = (filters: ShipmentFilters): ShipmentFilterQuery => {
  const customer = readNumberFilter(filters.customer);
  const shipToPartner = readNumberFilter(filters.shipToPartner);

  return {
    ...(customer === '' ? {} : { customerId: Number(customer) }),
    ...(shipToPartner === '' ? {} : { shipToPartnerId: Number(shipToPartner) }),
    ...(filters.progress === '' ? {} : { shipmentProgressCode: filters.progress }),
    ...(filters.inspection === ''
      ? {}
      : { shippingInspectionRequired: filters.inspection === 'true' }),
    ...(readQuery(filters.q) === '' ? {} : { q: readQuery(filters.q) }),
    ...(filters.ready === 'true' ? { completionReadyOnly: true } : {}),
    ...(filters.replaced === 'true' ? { hasReplacement: true } : {}),
    ...(readNumberFilter(filters.businessUnit) === ''
      ? {}
      : { businessUnitId: Number(filters.businessUnit) }),
    ...(filters.erp === '' ? {} : { erpSendStatus: filters.erp }),
  };
};

export interface FilterChip {
  key: keyof ShipmentFilters;
  label: string;
  removeLabel: string;
}

export interface FilterChipNames {
  customer: string;
  shipToPartner: string;
}

export const toFilterChips = (filters: ShipmentFilters, names: FilterChipNames): FilterChip[] => {
  const candidates: FilterChip[] = [
    {
      key: 'customer',
      label: t.filters.chipCustomer(names.customer),
      removeLabel: t.filters.chipRemoveCustomer,
    },
    {
      key: 'shipToPartner',
      label: t.filters.chipShipToPartner(names.shipToPartner),
      removeLabel: t.filters.chipRemoveShipToPartner,
    },
    {
      key: 'progress',
      label: t.filters.chipProgress(progressLabel(filters.progress)),
      removeLabel: t.filters.chipRemoveProgress,
    },
    {
      key: 'inspection',
      label: t.filters.chipInspection(
        filters.inspection === 'true'
          ? t.filters.inspectionRequired
          : t.filters.inspectionNotRequired,
      ),
      removeLabel: t.filters.chipRemoveInspection,
    },
  ];

  candidates.push(
    {
      key: 'erp',
      label: t.board.chipErp(filters.erp === '' ? '' : t.bu012.erpStatus[filters.erp]),
      removeLabel: t.board.chipRemoveErp,
    },
    { key: 'q', label: t.filters.chipQ(filters.q), removeLabel: t.filters.chipRemoveQ },
    { key: 'ready', label: t.filters.readyOnly, removeLabel: t.filters.chipRemoveReadyOnly },
    {
      key: 'replaced',
      label: t.filters.hasReplacement,
      removeLabel: t.filters.chipRemoveHasReplacement,
    },
  );

  return candidates.filter((chip) => filters[chip.key] !== '');
};
