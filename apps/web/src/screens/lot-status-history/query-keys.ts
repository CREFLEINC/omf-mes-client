import type { LotFilters } from './filters';

type QueryKey = readonly unknown[];

const ROOT_KEY = 'lot-status-history';

type LotScopeFilters = Omit<LotFilters, 'sort'>;

const copyLotScope = (filters: LotFilters): LotScopeFilters => ({
  lotType: filters.lotType,
  q: filters.q,
  item: filters.item,
  status: filters.status,
  warehouse: filters.warehouse,
  location: filters.location,
  ...((filters.inboundLot ?? '') === '' ? {} : { inboundLot: filters.inboundLot }),
  ...(filters.wipRemainingOnly === false ? { wipRemainingOnly: false } : {}),
  ...((filters.changedFrom ?? '') === '' ? {} : { changedFrom: filters.changedFrom }),
  ...((filters.changedTo ?? '') === '' ? {} : { changedTo: filters.changedTo }),
});

const copyLotListFilters = (filters: LotFilters): LotFilters => ({
  ...copyLotScope(filters),
  sort: filters.sort,
});

export const lotStatusKeys = {
  summary: (filters: LotFilters): QueryKey => [ROOT_KEY, 'summary', copyLotScope(filters)],
  list: (filters: LotFilters, page: number, size: number): QueryKey => [
    ROOT_KEY,
    'list',
    copyLotListFilters(filters),
    page,
    size,
  ],
  detail: (lotId: number | null): QueryKey => [ROOT_KEY, 'detail', lotId],
  holds: (lotId: number | null, page = 1): QueryKey => [ROOT_KEY, 'holds', lotId, page],
  actors: [ROOT_KEY, 'actors'] as const,
  lotTimeline: (lotId: number): QueryKey => [ROOT_KEY, 'lot-timeline', lotId],
  workOrder: (workOrderId: number | null): QueryKey => [ROOT_KEY, 'work-order', workOrderId],
  wipHistory: (lotId: number | null, page = 1): QueryKey => [ROOT_KEY, 'wip-history', lotId, page],
  wipAdjustReasons: [ROOT_KEY, 'wip-adjust-reasons'] as const,
};
