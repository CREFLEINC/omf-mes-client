import type { components, paths } from '@omf-mes/api-client';

export type Mold = components['schemas']['Mold'];

export type ToolSort = NonNullable<
  NonNullable<paths['/mdm/molds']['get']['parameters']['query']>['sort']
>;

export interface ToolFilters {
  q: string;
  plantId: string;
  toolTypeCode: string;
  guaranteedShotCountMissing: boolean;
  pmDueOnly: boolean;
  sort: ToolSort;
  includeInactive: boolean;
}

export interface ToolFormValues {
  moldCode: string;
  moldName: string;
  toolTypeCode: string;
  plantId: string;
  cavityCount: string;
  activeCavityCount: string;
  activeCavityReason: string;
  guaranteedShotCount: string;
  pmTriggerTypeCode: string;
  pmCycleInterval: string;
  pmCycleUnitCode: string;
}
