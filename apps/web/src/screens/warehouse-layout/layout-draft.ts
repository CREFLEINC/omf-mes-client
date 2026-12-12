import type { components } from '@omf-mes/api-client';

export interface MarkerShape {
  width: number;
  height: number;
  rotation: number;
}

export interface MarkerDraft extends MarkerShape {
  locationId: number;
  x: number;
  y: number;
}

export const DEFAULT_MARKER_SHAPE: MarkerShape = { width: 0.12, height: 0.05, rotation: 0 };

export const MARKER_MIN_SIZE = 0.02;

export type LayoutDraft = MarkerDraft[];

const round = (value: number): number => Math.round(value * 10000) / 10000;

export const toRatio = (value: number): number => {
  if (Number.isNaN(value)) return 0;

  return round(Math.min(1, Math.max(0, value)));
};

export const toSize = (value: number, fallback: number): number => {
  if (!Number.isFinite(value)) return fallback;

  return round(Math.min(1, Math.max(MARKER_MIN_SIZE, value)));
};

export const toRotation = (value: number): number => {
  if (!Number.isFinite(value)) return 0;

  const folded = Math.round((((value % 360) + 360) % 360) * 10) / 10;

  return folded === 360 ? 0 : folded;
};

export const toShape = (source: MarkerShape): MarkerShape => ({
  width: toSize(source.width, DEFAULT_MARKER_SHAPE.width),
  height: toSize(source.height, DEFAULT_MARKER_SHAPE.height),
  rotation: toRotation(source.rotation),
});

export const hasMarker = (draft: LayoutDraft, locationId: number): boolean =>
  draft.some((marker) => marker.locationId === locationId);

export const placeMarker = (
  draft: LayoutDraft,
  locationId: number,
  x: number,
  y: number,
): LayoutDraft => {
  if (!hasMarker(draft, locationId)) {
    return [...draft, { locationId, x: toRatio(x), y: toRatio(y), ...DEFAULT_MARKER_SHAPE }];
  }

  return draft.map((marker) =>
    marker.locationId === locationId ? { ...marker, x: toRatio(x), y: toRatio(y) } : marker,
  );
};

export const shapeMarker = (
  draft: LayoutDraft,
  locationId: number,
  shape: Partial<MarkerShape>,
): LayoutDraft =>
  draft.map((marker) =>
    marker.locationId === locationId
      ? {
          ...marker,
          ...(shape.width === undefined ? {} : { width: toSize(shape.width, marker.width) }),
          ...(shape.height === undefined ? {} : { height: toSize(shape.height, marker.height) }),
          ...(shape.rotation === undefined ? {} : { rotation: toRotation(shape.rotation) }),
        }
      : marker,
  );

export const removeMarker = (draft: LayoutDraft, locationId: number): LayoutDraft =>
  draft.filter((marker) => marker.locationId !== locationId);

export const isDirty = (draft: LayoutDraft, original: LayoutDraft): boolean => {
  if (draft.length !== original.length) return true;

  const byId = new Map(original.map((marker) => [marker.locationId, marker]));

  return draft.some((marker) => {
    const before = byId.get(marker.locationId);

    if (before === undefined) return true;

    return (
      before.x !== marker.x ||
      before.y !== marker.y ||
      before.width !== marker.width ||
      before.height !== marker.height ||
      before.rotation !== marker.rotation
    );
  });
};

export const toReplaceBody = (
  draft: LayoutDraft,
  drawingAttachmentId: number | null,
): components['schemas']['WarehouseLayoutReplace'] => ({
  markers: draft.map((marker) => ({
    locationId: marker.locationId,
    x: marker.x,
    y: marker.y,
    width: marker.width,
    height: marker.height,
    rotation: marker.rotation,
  })),
  ...(drawingAttachmentId === null ? {} : { drawingAttachmentId }),
});

export const DRAWING_MIME_TYPES = ['image/png', 'image/jpeg'] as const;

export const DRAWING_MAX_BYTES = 10 * 1024 * 1024;

export const checkDrawingFile = (file: { type: string; size: number }): 'ok' | 'type' | 'size' => {
  if (!DRAWING_MIME_TYPES.includes(file.type as (typeof DRAWING_MIME_TYPES)[number])) return 'type';
  if (file.size > DRAWING_MAX_BYTES) return 'size';

  return 'ok';
};
