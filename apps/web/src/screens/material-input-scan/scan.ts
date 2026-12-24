import type { components, FourMChangeForward } from '@omf-mes/api-client';

type Lot = components['schemas']['Lot'];

type LotResponse = Lot;
export type EarlierStock = components['schemas']['EarlierStock'];
type MoldResponse = components['schemas']['Mold'];

export const normalizeScanCode = (raw: string): string | null => {
  const trimmed = raw.trim();

  return trimmed === '' ? null : trimmed;
};

const INPUT_ALLOWED_STATUS = 'NORMAL';

export const isInputAllowedStatus = (statusCode: string): boolean =>
  statusCode.trim() === INPUT_ALLOWED_STATUS;

export type LotLifecycleBlock = 'WAITING' | 'VOIDED';

export const lifecycleBlockOf = (
  lot: Pick<LotResponse, 'lifecycleStatusCode'>,
): LotLifecycleBlock | null => {
  const code = lot.lifecycleStatusCode;

  return code === 'WAITING' || code === 'VOIDED' ? code : null;
};

export interface WipLotInfo {
  operationSeq: number | null;
  processName: string | null;
  producedQty: number | null;
  remainingQty: number | null;
  lookedUpAt: string;
}

const WIP_LOT_TYPE = 'WIP';

export const isWipLot = (lot: Pick<LotResponse, 'lotTypeCode'>): boolean =>
  lot.lotTypeCode === WIP_LOT_TYPE;

export type InputPath = 'LIST';

export type InputCheckVerdict =
  | { accepted: true; remainingQty?: number; earlierStock?: EarlierStock }
  | { accepted: false; reason: string | null };

export type StockLeft = Pick<WipLotInfo, 'remainingQty' | 'lookedUpAt'>;

const wipInfoOf = (lot: LotResponse, now: Date): WipLotInfo | null =>
  isWipLot(lot)
    ? {
        operationSeq: lot.producedOperation?.operationSeq ?? null,
        processName: lot.producedOperation?.processName ?? null,
        producedQty: lot.wipProducedQty ?? null,
        remainingQty: lot.wipRemainingQty ?? null,
        lookedUpAt: now.toISOString(),
      }
    : null;

export interface ScannedMaterial {
  lotId: number;
  lotNo: string;
  itemId: number;
  uomId: number;
  statusCode: string;
  isHeld: boolean;
  fourMChange: FourMChangeForward | null;
  wip?: WipLotInfo | null;
  inProcess?: StockLeft | null;
  inputPath?: InputPath;
  givenQty?: number;
}

export const toScannedMaterial = (lot: LotResponse, now: Date = new Date()): ScannedMaterial => ({
  lotId: lot.lotId,
  lotNo: lot.lotNo,
  itemId: lot.itemId,
  uomId: lot.uomId,
  statusCode: lot.statusCode,
  isHeld: lot.held ?? false,
  fourMChange: lot.fourMChange ?? null,
  wip: wipInfoOf(lot, now),
});

export interface ScannedMold {
  moldId: number;
  moldCode: string;
  moldName: string;
  currentShotCount: number;
  guaranteedShotCount: number | null;
  availableShotCount: number | null;
}

export const toScannedMold = (mold: MoldResponse): ScannedMold => ({
  moldId: mold.moldId,
  moldCode: mold.moldCode,
  moldName: mold.moldName,
  currentShotCount: mold.currentShotCount,
  guaranteedShotCount: mold.guaranteedShotCount ?? null,
  availableShotCount: mold.availableShotCount ?? null,
});

export type ScanOutcome =
  | { kind: 'material'; code: string; material: ScannedMaterial; earlierStock?: EarlierStock }
  | { kind: 'mold'; code: string; mold: ScannedMold }
  | { kind: 'duplicate'; code: string; lotNo: string }
  | { kind: 'blocked-status'; code: string; lotNo: string; statusCode: string }
  | { kind: 'blocked-lifecycle'; code: string; lotNo: string; lifecycle: LotLifecycleBlock }
  | { kind: 'material-scan-off'; code: string; lotNo: string; itemId: number }
  | { kind: 'rejected'; code: string; lotNo: string; reason: string | null }
  | { kind: 'ambiguous'; count: number }
  | { kind: 'not-found'; code: string };

export interface ScanDraft {
  materials: ScannedMaterial[];
  mold: ScannedMold | null;
}

export const EMPTY_SCAN_DRAFT: ScanDraft = { materials: [], mold: null };

export const applyScan = (draft: ScanDraft, outcome: ScanOutcome): ScanDraft => {
  switch (outcome.kind) {
    case 'material':
      return { ...draft, materials: [...draft.materials, outcome.material] };
    case 'mold':
      return { ...draft, mold: outcome.mold };
    case 'duplicate':
    case 'blocked-status':
    case 'blocked-lifecycle':
    case 'material-scan-off':
    case 'rejected':
    case 'ambiguous':
    case 'not-found':
      return draft;
  }
};

export const hasMaterial = (draft: ScanDraft, lotId: number): boolean =>
  draft.materials.some((material) => material.lotId === lotId);

export const isShotCountExceeded = (mold: ScannedMold): boolean =>
  mold.availableShotCount !== null && mold.availableShotCount <= 0;

export const needsMoldScan = (workOrder: {
  plannedMoldId?: number | null;
  previousMoldId?: number | null;
}): boolean =>
  workOrder.plannedMoldId != null && workOrder.previousMoldId !== workOrder.plannedMoldId;
