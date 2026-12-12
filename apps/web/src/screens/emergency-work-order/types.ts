import type { components, paths } from '@omf-mes/api-client';

export type Item = components['schemas']['Item'];
export type Bom = components['schemas']['Bom'];
export type Routing = components['schemas']['Routing'];
export type RoutingOperation = components['schemas']['RoutingOperation'];

export type ItemListResponse =
  paths['/mdm/items']['get']['responses']['200']['content']['application/json'];
export type BomListResponse =
  paths['/planning/boms']['get']['responses']['200']['content']['application/json'];
export type RoutingListResponse =
  paths['/planning/routings']['get']['responses']['200']['content']['application/json'];
export type RoutingOperationListResponse =
  paths['/planning/routings/{routingId}/operations']['get']['responses']['200']['content']['application/json'];

export type WorkOrder = components['schemas']['WorkOrder'];
export type WorkOrderListResponse =
  paths['/production/work-orders']['get']['responses']['200']['content']['application/json'];

export interface SelectedItem {
  itemId: number;
  itemCode: string;
  itemName: string;
  baseUomId: number;
}
