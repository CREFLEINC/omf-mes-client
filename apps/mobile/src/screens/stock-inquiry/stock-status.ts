import { messages } from '@omf-mes/i18n';

import type { Balance } from './queries';

const t = messages.stockInquiry.status;

export interface StockStatus {
  text: string;
  tone: 'error' | 'warning';
}

type StatusSource = Pick<
  Balance,
  'qualityStatusCode' | 'inventoryStatusCode' | 'heldLotCount' | 'blockedQty'
>;

const QUALITY: Readonly<Record<string, StockStatus>> = {
  DEFECTIVE: { text: t.defective, tone: 'error' },
  SCRAPPED: { text: t.scrapped, tone: 'error' },
  INSPECTION_PENDING: { text: t.inspectionPending, tone: 'warning' },
};

export const qualityStatusOf = (code: string | null | undefined): StockStatus | null =>
  code && code !== 'NORMAL' ? (QUALITY[code] ?? { text: code, tone: 'warning' }) : null;

export const stockStatusOf = ({
  qualityStatusCode,
  inventoryStatusCode,
  heldLotCount,
  blockedQty,
}: StatusSource): StockStatus | null => {
  const quality = qualityStatusOf(qualityStatusCode);

  if (quality !== null) return quality;

  if ((heldLotCount ?? 0) > 0 || inventoryStatusCode === 'ON_HOLD') {
    return { text: t.held, tone: 'warning' };
  }

  if (inventoryStatusCode === 'BLOCKED') return { text: t.blocked, tone: 'error' };

  return blockedQty > 0 ? { text: t.partlyHeld, tone: 'warning' } : null;
};
