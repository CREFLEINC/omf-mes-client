import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import type { Location } from '../../patterns/locations';
import { runRequest } from '../../patterns/request';
import { signal } from '../../patterns/scan-feedback';
import {
  NO_PLACES,
  placeVerdictOf,
  withPlace,
  withoutPlace,
  type FoundPlace,
  type LinePlaces,
  type PlaceProblem,
  type PlaceRefusal,
} from './placing';
import type { DraftLine } from './receipt';

export type PlaceBand =
  | { kind: 'checking' }
  | { kind: 'again'; lineIds: number[] }
  | { kind: 'placed'; lineIds: number[]; location: Location }
  | { kind: 'lotFirst' }
  | { kind: 'blocked'; problem: PlaceProblem; itemIds: number[] }
  | { kind: 'refused'; code: string; message: string; lineIds: number[] }
  | { kind: 'failed'; error: unknown };

export interface AskedPlace {
  location: Location;
  itemIds: number[];
  lineIds: number[];
}

const useFindPlace = () => {
  const { client } = useApiClient();

  return useCallback(
    async (code: string): Promise<FoundPlace | null> => {
      const found = await runRequest(() =>
        client.GET('/mdm/locations', { params: { query: { locationCode: code } } }),
      );
      const location = found.items.find((each) => each.locationCode === code);

      if (location === undefined) return null;
      if (!location.hasItemRestriction) return { location, itemIds: [] };

      const items = await runRequest(() =>
        client.GET('/mdm/locations/{locationId}/items', {
          params: { path: { locationId: location.locationId } },
        }),
      );

      return { location, itemIds: items.items.map((each) => each.itemId) };
    },
    [client],
  );
};

export const usePlacing = ({
  warehouseId,
  lines,
  onUnknownCode,
}: {
  warehouseId: number | null;
  lines: readonly DraftLine[];
  onUnknownCode: (code: string) => void;
}) => {
  const findPlace = useFindPlace();
  const [places, setPlaces] = useState<LinePlaces>(NO_PLACES);
  const [waitingIds, setWaitingIds] = useState<readonly number[]>([]);
  const [band, setBand] = useState<PlaceBand | null>(null);
  const [asked, setAsked] = useState<AskedPlace | null>(null);
  const seq = useRef(0);

  const linesOf = (lineIds: readonly number[]): DraftLine[] =>
    lines.filter((line) => lineIds.includes(line.goodsIssueLineId));

  const reset = useCallback((lineIds: readonly number[] = [], kept: LinePlaces = NO_PLACES) => {
    seq.current += 1;
    setPlaces(kept);
    setWaitingIds(lineIds);
    setBand(null);
    setAsked(null);
  }, []);

  const waitFor = (lineIds: readonly number[]) => {
    setPlaces((current) => withoutPlace(current, lineIds));
    setWaitingIds((current) => [...new Set([...current, ...lineIds])]);
  };

  const dropLots = (lineIds: readonly number[]) => {
    setPlaces((current) => withoutPlace(current, lineIds));
    setWaitingIds((current) => current.filter((id) => !lineIds.includes(id)));
    setBand(null);
  };

  const addLots = (lineIds: number[]): boolean => {
    const again = lineIds.every((id) => waitingIds.includes(id));

    waitFor(lineIds);
    setBand(again ? { kind: 'again', lineIds } : null);

    return again;
  };

  const place = (location: Location, lineIds: number[], undesignatedItemIds: number[]) => {
    setPlaces((current) => withPlace(current, linesOf(lineIds), location, undesignatedItemIds));
    setWaitingIds((current) => current.filter((id) => !lineIds.includes(id)));
    setBand({ kind: 'placed', lineIds, location });
    setAsked(null);
    signal('confirm');
  };

  const refuse = (next: PlaceBand) => {
    setBand(next);
    signal('reject');
  };

  const scanPlace = async (code: string): Promise<void> => {
    if (warehouseId === null) return;

    seq.current += 1;
    const mine = seq.current;
    const lineIds = [...waitingIds];
    setAsked(null);
    setBand({ kind: 'checking' });

    let found: FoundPlace | null;
    try {
      found = await findPlace(code);
    } catch (error) {
      if (mine === seq.current) refuse({ kind: 'failed', error });
      return;
    }

    if (mine !== seq.current) return;

    if (found === null) {
      setBand(null);
      onUnknownCode(code);
      return;
    }

    if (lineIds.length === 0) {
      refuse({ kind: 'lotFirst' });
      return;
    }

    const verdict = placeVerdictOf(found, warehouseId, linesOf(lineIds));

    switch (verdict.kind) {
      case 'ok':
        place(found.location, lineIds, []);
        return;
      case 'undesignated':
        setBand(null);
        setAsked({ location: found.location, itemIds: verdict.itemIds, lineIds });
        signal('warn');
        return;
      case 'blocked':
        refuse(verdict);
        return;
    }
  };

  return {
    places,
    waitingIds,
    band,
    asked,
    checking: band?.kind === 'checking',
    reset,
    addLots,
    dropLots,
    scanPlace,
    acceptAsked: () => {
      if (asked !== null) place(asked.location, asked.lineIds, asked.itemIds);
    },
    declineAsked: () => {
      setAsked(null);
    },
    takeRefusal: (refusal: PlaceRefusal) => {
      waitFor(refusal.lineIds);

      if (refusal.kind === 'undesignated') {
        setBand(null);
        setAsked(refusal);
        signal('warn');
        return;
      }

      refuse({ ...refusal, kind: 'refused' });
    },
  };
};
