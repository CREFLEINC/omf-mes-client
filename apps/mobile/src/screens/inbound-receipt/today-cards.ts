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
}

const isStoredLot = (value: unknown): value is StoredLot =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as StoredLot).inboundLotId === 'number' &&
  typeof (value as StoredLot).inboundLotNo === 'string';

export const loadScannedLotIds = async (): Promise<Set<number>> => {
  try {
    const stored = JSON.parse(
      (await readLocal(TODAY_CARDS_KEY)) ?? 'null',
    ) as Partial<Stored> | null;

    return new Set(
      Array.isArray(stored?.lots)
        ? stored.lots.filter(isStoredLot).map((lot) => lot.inboundLotId)
        : [],
    );
  } catch {
    return new Set();
  }
};

export const parseTodayCards = (raw: string | null, businessDate: string): CardState[] => {
  if (raw === null) return [];

  try {
    const stored = JSON.parse(raw) as Partial<Stored> | null;

    if (stored?.businessDate !== businessDate || !Array.isArray(stored.lots)) return [];

    return stored.lots.filter(isStoredLot).map((lot) => ({
      inboundLotId: lot.inboundLotId,
      inboundLotNo: lot.inboundLotNo,
      created: false,
      registered: new Map(),
    }));
  } catch {
    return [];
  }
};

export const serializeTodayCards = (cards: readonly CardState[], businessDate: string): string =>
  JSON.stringify({
    businessDate,
    lots: cards.map(({ inboundLotId, inboundLotNo }) => ({ inboundLotId, inboundLotNo })),
  } satisfies Stored);

export const useTodayCards = (): [CardState[], Dispatch<SetStateAction<CardState[]>>] => {
  const [businessDate] = useState(() => businessDateOf(new Date()));
  const [cards, setCards] = useState<CardState[]>([]);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void readLocal(TODAY_CARDS_KEY)
      .catch(() => null)
      .then((raw) => {
        if (cancelled) return;

        const saved = parseTodayCards(raw, businessDate);
        setCards((current) => [
          ...saved.map(
            (card) => current.find((each) => each.inboundLotId === card.inboundLotId) ?? card,
          ),
          ...current.filter(
            (each) => !saved.some((card) => card.inboundLotId === each.inboundLotId),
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

    void writeLocal(TODAY_CARDS_KEY, serializeTodayCards(cards, businessDate)).catch(
      () => undefined,
    );
  }, [cards, restored, businessDate]);

  return [cards, setCards];
};
