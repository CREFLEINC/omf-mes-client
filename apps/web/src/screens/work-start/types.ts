import type { components, paths } from '@omf-mes/api-client';

export type WorkOrder = components['schemas']['WorkOrder'];
export type WorkOrderListResponse = Omit<
  paths['/production/work-orders']['get']['responses']['200']['content']['application/json'],
  'items'
> & { items: WorkOrder[] };

export type WorkSession = components['schemas']['WorkSession'];
export type WorkSessionCreate = components['schemas']['WorkSessionCreate'];
export type WorkSessionEventCreate = components['schemas']['WorkSessionEventCreate'];
export type ControlOverride = components['schemas']['ControlOverride'];

export type Terminal = components['schemas']['Terminal'];
export type Worker = components['schemas']['Worker'];
export type WorkSessionWorker = components['schemas']['WorkSessionWorker'];

export type InspectionRequest = components['schemas']['InspectionRequest'];
