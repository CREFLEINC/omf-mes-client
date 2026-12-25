import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

import { readLocal, writeLocal } from '../../patterns/local-store';
import { businessDateOf, type CardState } from './receipt';

export const TODAY_CARDS_KEY = 'inbound-receipt-today';

interface StoredLot {
  inboundLotId: number;
  inboundLotNo: string;
}

interface Stored {
  businessDate: string;
  lots: StoredLot[];
  carriedIds?: number[];
}

const CARRIED_LIMIT = 200;

export interface ScannedHere {
  cards: CardState[];
  carriedIds: number[];
}

const isStoredLot = (value: unknown): value is StoredLot =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as StoredLot).inboundLotId === 'number' &&
  typeof (value as StoredLot).inboundLotNo === 'string';

const isLotId = (value: unknown): value is number => typeof value === 'number';

export const parseTodayCards = (raw: string | null, businessDate: string): ScannedHere => {
  const none: ScannedHere = { cards: [], carriedIds: [] };

  if (raw === null) return none;

  try {
    const stored = JSON.parse(raw) as Partial<Stored> | null;
    const lots = Array.isArray(stored?.lots) ? stored.lots.filter(isStoredLot) : [];
    const carriedIds = Array.isArray(stored?.carriedIds) ? stored.carriedIds.filter(isLotId) : [];

    if (stored?.businessDate !== businessDate) {
      const earlier = new Set([...carriedIds, ...lots.map((lot) => lot.inboundLotId)]);

      return { cards: [], carriedIds: [...earlier].slice(-CARRIED_LIMIT) };
    }

    return {
      cards: lots.map((lot) => ({
        inboundLotId: lot.inboundLotId,
        inboundLotNo: lot.inboundLotNo,
        created: false,
        registered: new Map(),
      })),
      carriedIds,
    };
  } catch {
    return none;
  }
};

export const serializeTodayCards = (
  cards: readonly CardState[],
  businessDate: string,
  carriedIds: readonly number[],
): string =>
  JSON.stringify({
    businessDate,
    lots: cards.map(({ inboundLotId, inboundLotNo }) => ({ inboundLotId, inboundLotNo })),
    carriedIds: [...carriedIds],
  } satisfies Stored);

export const useTodayCards = (): [
  CardState[],
  Dispatch<SetStateAction<CardState[]>>,
  readonly number[],
] => {
  const [businessDate] = useState(() => businessDateOf(new Date()));
  const [cards, setCards] = useState<CardState[]>([]);
  const [carriedIds, setCarriedIds] = useState<readonly number[]>([]);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void readLocal(TODAY_CARDS_KEY)
      .catch(() => null)
      .then((raw) => {
        if (cancelled) return;

        const saved = parseTodayCards(raw, businessDate);
        setCarriedIds(saved.carriedIds);
        setCards((current) => [
          ...saved.cards.map(
            (card) => current.find((each) => each.inboundLotId === card.inboundLotId) ?? card,
          ),
          ...current.filter(
            (each) => !saved.cards.some((card) => card.inboundLotId === each.inboundLotId),
          ),
        ]);
        setRestored(true);
      });

    return () => {
      cancelled = true;
    };
  }, [businessDate]);

  useEffect(() => {
    if (!restored) return;

    void writeLocal(TODAY_CARDS_KEY, serializeTodayCards(cards, businessDate, carriedIds)).catch(
      () => undefined,
    );
  }, [cards, restored, businessDate, carriedIds]);

  return [cards, setCards, carriedIds];
};
