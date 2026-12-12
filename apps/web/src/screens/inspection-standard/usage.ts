import type { PlanFilters } from './types';

export type PlanUsage = 'all' | 'active' | 'inactive';

export const usageOf = (filters: PlanFilters): PlanUsage =>
  filters.inactiveOnly ? 'inactive' : filters.includeInactive ? 'all' : 'active';

export const withUsage = (filters: PlanFilters, usage: PlanUsage): PlanFilters => ({
  ...filters,
  includeInactive: usage !== 'active',
  inactiveOnly: usage === 'inactive',
});
