import type { components } from '@omf-mes/api-client';

import { toRatio, toShape, type MarkerDraft } from './layout-draft';

type WarehouseLayout = components['schemas']['WarehouseLayout'];
type Location = components['schemas']['Location'];

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface LayoutView {
  warehouseId: number;
  drawingAttachmentId: number | null;
  markers: MarkerDraft[];
}

export type LocationView = Location;

const nullable = <T>(value: T | null | undefined): T | null => value ?? null;

export const toLayoutView = (source: WarehouseLayout): LayoutView => ({
  warehouseId: source.warehouseId,
  drawingAttachmentId: nullable(source.drawingAttachmentId),
  markers: source.markers.map((marker) => ({
    locationId: marker.locationId,
    x: toRatio(marker.x),
    y: toRatio(marker.y),
    ...toShape(marker),
  })),
});
