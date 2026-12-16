import type { ApiClient } from '@omf-mes/api-client';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  hasMaterial,
  isWipLot,
  lifecycleBlockOf,
  toScannedMaterial,
  toScannedMold,
  type ScanDraft,
  isInputAllowedStatus,
  type InputCheckVerdict,
  type InputPath,
  type ScanOutcome,
  type StockLeft,
} from './scan';

type Client = ApiClient['client'];
type LotItem = Parameters<typeof toScannedMaterial>[0];

const toLotOutcome = (
  draft: ScanDraft,
  code: string,
  lot: LotItem,
  options: ScanLookupOptions,
): ScanOutcome => {
  if (hasMaterial(draft, lot.lotId)) return { kind: 'duplicate', code, lotNo: lot.lotNo };

  if (options.materialScanOff === true && !isWipLot(lot)) {
    return { kind: 'material-scan-off', code, lotNo: lot.lotNo, itemId: lot.itemId };
  }

  const lifecycle = lifecycleBlockOf(lot);
  if (lifecycle !== null) return { kind: 'blocked-lifecycle', code, lotNo: lot.lotNo, lifecycle };

  const scanned = toScannedMaterial(lot);
  if (!isInputAllowedStatus(scanned.statusCode)) {
    return { kind: 'blocked-status', code, lotNo: scanned.lotNo, statusCode: scanned.statusCode };
  }
  const inProcess =
    lot.lotTypeCode === 'PRODUCTION' && options.inProcessQty !== undefined
      ? { remainingQty: options.inProcessQty, lookedUpAt: new Date().toISOString() }
      : null;
  const material = inProcess === null ? scanned : { ...scanned, inProcess };

  return {
    kind: 'material',
    code,
    material:
      options.inputPath === undefined ? material : { ...material, inputPath: options.inputPath },
  };
};

const isServerJudgedLot = (lot: LotItem): boolean =>
  isWipLot(lot) || lot.lotTypeCode === 'PRODUCTION';

const checkIssued = async (
  lot: LotItem,
  outcome: ScanOutcome,
  options: ScanLookupOptions,
): Promise<ScanOutcome> => {
  if (outcome.kind !== 'material' || isServerJudgedLot(lot) || options.isIssuedLot === undefined) {
    return outcome;
  }
  const issued = await options.isIssuedLot(outcome.material.lotId);

  return issued === false
    ? { kind: 'not-issued', code: outcome.code, lotNo: outcome.material.lotNo }
    : outcome;
};

const checkInput = async (
  lot: LotItem,
  outcome: ScanOutcome,
  options: ScanLookupOptions,
): Promise<ScanOutcome> => {
  if (outcome.kind !== 'material') return outcome;
  const verdict =
    options.checkInput === undefined ? null : await options.checkInput(outcome.material.lotId);
  if (verdict === null) return checkIssued(lot, outcome, options);

  return verdict.accepted
    ? outcome
    : {
        kind: 'rejected',
        code: outcome.code,
        lotNo: outcome.material.lotNo,
        reason: verdict.reason,
      };
};

const fillInProcessLeft = async (
  lot: LotItem,
  outcome: ScanOutcome,
  options: ScanLookupOptions,
): Promise<ScanOutcome> => {
  if (
    outcome.kind !== 'material' ||
    lot.lotTypeCode !== 'PRODUCTION' ||
    (outcome.material.inProcess ?? null) !== null ||
    options.inProcessLeftOf === undefined
  ) {
    return outcome;
  }
  const inProcess = await options.inProcessLeftOf(lot.lotId);

  return inProcess === null
    ? outcome
    : { ...outcome, material: { ...outcome.material, inProcess } };
};

const judgeLot = async (
  draft: ScanDraft,
  code: string,
  lot: LotItem,
  options: ScanLookupOptions,
): Promise<ScanOutcome> =>
  fillInProcessLeft(
    lot,
    await checkInput(lot, toLotOutcome(draft, code, lot, options), options),
    options,
  );

const lookupScan = async (
  client: Client,
  draft: ScanDraft,
  code: string,
  options: ScanLookupOptions,
): Promise<ScanOutcome> => {
  const exact = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { lotNo: code } } }),
  );

  const exactLot = exact.items[0];
  if (exactLot !== undefined) return judgeLot(draft, code, exactLot, options);

  const lots = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { q: code } } }),
  );

  if (lots.items.length > 1) return { kind: 'ambiguous', count: lots.items.length };

  const lot = lots.items[0];
  if (lot !== undefined) return judgeLot(draft, code, lot, options);

  const molds = await runRequest(() =>
    client.GET('/mdm/molds', { params: { query: { q: code } } }),
  );

  if (molds.items.length > 1) return { kind: 'ambiguous', count: molds.items.length };

  const mold = molds.items[0];

  return mold === undefined
    ? { kind: 'not-found', code }
    : { kind: 'mold', code, mold: toScannedMold(mold) };
};

export interface ScanLookupOptions {
  materialScanOff?: boolean;
  inputPath?: InputPath;
  inProcessQty?: number;
  isIssuedLot?: (lotId: number) => Promise<boolean | null>;
  checkInput?: (lotId: number) => Promise<InputCheckVerdict | null>;
  inProcessLeftOf?: (lotId: number) => Promise<StockLeft | null>;
}

export interface ScanLookupVariables extends ScanLookupOptions {
  draft: ScanDraft;
  code: string;
}

export type ScanLookupResult = UseMutationResult<ScanOutcome, Error, ScanLookupVariables>;

export const useScanLookup = (): ScanLookupResult => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: ({ draft, code, ...options }: ScanLookupVariables) =>
      lookupScan(client, draft, code, options),
  });
};
