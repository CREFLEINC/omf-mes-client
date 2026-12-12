import type { components } from '@omf-mes/api-client';

type LotResponse = components['schemas']['Lot'];

export const normalizeScanCode = (raw: string): string | null => {
  const trimmed = raw.trim();

  return trimmed === '' ? null : trimmed;
};

export interface ScannedPart {
  lotId: number;
  lotNo: string;
  itemId: number;
  uomId: number;
  statusCode: string;
  isHeld: boolean;
}

export const toScannedPart = (lot: LotResponse): ScannedPart => ({
  lotId: lot.lotId,
  lotNo: lot.lotNo,
  itemId: lot.itemId,
  uomId: lot.uomId,
  statusCode: lot.statusCode,
  isHeld: lot.held ?? false,
});

export type ScanOutcome =
  | { kind: 'part'; code: string; part: ScannedPart }
  | { kind: 'ambiguous'; count: number }
  | { kind: 'not-found'; code: string };
