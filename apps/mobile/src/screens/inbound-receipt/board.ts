import type { InboundLot, InboundLotDetail } from '@omf-mes/api-client';

import { isReceiving } from './receipt';

export interface DoneLot {
  lot: InboundLot;
  canReopen: boolean;
}

export interface Board {
  mine: InboundLot[];
  others: InboundLot[];
  done: DoneLot[];
}

export interface BoardSource {
  cardIds: readonly number[];
  carriedIds: readonly number[];
  details: readonly InboundLotDetail[];
  closable: readonly InboundLot[];
  reopenable: readonly InboundLot[];
}

const newerOf = (left: InboundLot, right: InboundLot | undefined): InboundLot =>
  right !== undefined && right.versionNo >= left.versionNo ? right : left;

const canReopenOf = (lot: InboundLot): boolean =>
  lot.reopenable || lot.reopenBlockerCode === 'OPEN_RECEIPT_EXISTS';

export const boardOf = ({
  cardIds,
  carriedIds,
  details,
  closable,
  reopenable,
}: BoardSource): Board => {
  const newestCardIds = [...cardIds].reverse();
  const mineIds = new Set([...newestCardIds, ...[...carriedIds].reverse()]);
  const listed = new Map([...reopenable, ...closable].map((lot) => [lot.inboundLotId, lot]));
  const latest = new Map<number, InboundLot>(listed);

  for (const detail of details) {
    latest.set(detail.inboundLotId, newerOf(listed.get(detail.inboundLotId) ?? detail, detail));
  }

  const latestOf = (id: number): InboundLot[] => {
    const lot = latest.get(id);

    return lot === undefined ? [] : [lot];
  };
  const reopenableIds = new Set(reopenable.map((lot) => lot.inboundLotId));
  const closedHere = newestCardIds.filter((id) => !reopenableIds.has(id));

  return {
    mine: [...mineIds].flatMap(latestOf).filter(isReceiving),
    others: closable
      .filter((lot) => !mineIds.has(lot.inboundLotId))
      .flatMap((lot) => latestOf(lot.inboundLotId))
      .filter(isReceiving),
    done: [
      ...[...reopenableIds]
        .flatMap(latestOf)
        .filter((lot) => !isReceiving(lot))
        .map((lot) => ({ lot, canReopen: true })),
      ...closedHere
        .flatMap(latestOf)
        .filter((lot) => !isReceiving(lot) && lot.statusCode !== 'VOIDED')
        .map((lot) => ({ lot, canReopen: canReopenOf(lot) })),
    ],
  };
};

export const lotCountOf = (lots: readonly InboundLot[]): number =>
  lots.reduce((sum, lot) => sum + lot.lotCount, 0);
