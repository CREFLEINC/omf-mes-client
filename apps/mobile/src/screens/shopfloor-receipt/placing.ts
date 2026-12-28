import type { ApiError } from '@omf-mes/api-client';

import { PUTAWAY_STAGING, type Location } from '../../patterns/locations';
import type { DraftLine } from './receipt';

export interface LinePlace {
  location: Location;
  confirmUndesignated: boolean;
}

export type LinePlaces = ReadonlyMap<number, LinePlace>;

export const NO_PLACES: LinePlaces = new Map();

export interface FoundPlace {
  location: Location;
  itemIds: readonly number[];
}

export type PlaceProblem =
  'INACTIVE' | 'OTHER_WAREHOUSE' | 'STAGING' | 'NOT_LEAF' | 'RESTRICTED_LOCATION';

export type PlaceVerdict =
  | { kind: 'ok' }
  | { kind: 'undesignated'; itemIds: number[] }
  | { kind: 'blocked'; problem: PlaceProblem; itemIds: number[] };

export const placeVerdictOf = (
  { location, itemIds }: FoundPlace,
  warehouseId: number,
  lines: readonly Pick<DraftLine, 'itemId'>[],
): PlaceVerdict => {
  const blocked = (problem: PlaceProblem, items: number[] = []): PlaceVerdict => ({
    kind: 'blocked',
    problem,
    itemIds: items,
  });

  if (!location.isActive) return blocked('INACTIVE');
  if (location.warehouseId !== warehouseId) return blocked('OTHER_WAREHOUSE');
  if (location.systemRoleCode === PUTAWAY_STAGING) return blocked('STAGING');
  if (!location.isLeaf) return blocked('NOT_LEAF');

  const outside = [...new Set(lines.map((line) => line.itemId))].filter(
    (itemId) => !itemIds.includes(itemId),
  );

  if (outside.length === 0) return { kind: 'ok' };

  return location.itemRestricted
    ? blocked('RESTRICTED_LOCATION', outside)
    : { kind: 'undesignated', itemIds: outside };
};

export const withPlace = (
  places: LinePlaces,
  lines: readonly Pick<DraftLine, 'goodsIssueLineId' | 'itemId'>[],
  location: Location,
  undesignatedItemIds: readonly number[],
): LinePlaces =>
  new Map([
    ...places,
    ...lines.map(
      (line) =>
        [
          line.goodsIssueLineId,
          { location, confirmUndesignated: undesignatedItemIds.includes(line.itemId) },
        ] as const,
    ),
  ]);

export const withoutPlace = (places: LinePlaces, lineIds: readonly number[]): LinePlaces =>
  new Map([...places].filter(([lineId]) => !lineIds.includes(lineId)));

const PLACE_FIELD = /^lines\[(\d+)\]\.(?:putawayLocationId|confirmUndesignated)$/;
const NEEDS_CONFIRM = 'UNDESIGNATED_NEEDS_CONFIRM';

export type PlaceRefusal =
  | { kind: 'undesignated'; location: Location; itemIds: number[]; lineIds: number[] }
  | { kind: 'blocked'; lineIds: number[]; code: string; message: string };

export const placeRefusalOf = (
  error: ApiError,
  lines: readonly DraftLine[],
  places: LinePlaces,
): PlaceRefusal | null => {
  if (error.kind !== 'validation') return null;

  const refused = error.errors.map((item) => {
    const index = PLACE_FIELD.exec(item.field ?? '')?.[1];
    const line = index === undefined ? undefined : lines[Number(index)];

    return line === undefined ? null : { line, item };
  });
  const [first] = refused;

  if (first === undefined || first === null || refused.includes(null)) return null;

  if (first.item.code === NEEDS_CONFIRM) {
    const location = places.get(first.line.goodsIssueLineId)?.location;

    if (location === undefined) return null;

    return {
      kind: 'undesignated',
      location,
      itemIds: [first.line.itemId],
      lineIds: lines
        .filter(
          (line) =>
            line.itemId === first.line.itemId &&
            places.get(line.goodsIssueLineId)?.location.locationId === location.locationId,
        )
        .map((line) => line.goodsIssueLineId),
    };
  }

  return {
    kind: 'blocked',
    lineIds: refused.flatMap((each) => (each === null ? [] : [each.line.goodsIssueLineId])),
    code: first.item.code,
    message: first.item.message,
  };
};
