import type { ApiClient } from '@omf-mes/api-client';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { appendPopDiag } from '../../patterns/pop-request-diag';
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

export const SCAN_TIMEOUT_MS = 10_000;

export class ScanTimeoutError extends Error {
  constructor() {
    super('스캔 조회 시간이 지났습니다.');
    this.name = 'ScanTimeoutError';
  }
}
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

const checkInput = async (
  outcome: ScanOutcome,
  options: ScanLookupOptions,
): Promise<ScanOutcome> => {
  if (outcome.kind !== 'material') return outcome;
  const verdict =
    options.checkInput === undefined
      ? null
      : await options.checkInput(outcome.material.lotId, options.signal);
  if (verdict === null) return outcome;
  if (!verdict.accepted) {
    return {
      kind: 'rejected',
      code: outcome.code,
      lotNo: outcome.material.lotNo,
      reason: verdict.reason,
    };
  }

  const { remainingQty, earlierStock } = verdict;

  return {
    ...outcome,
    ...(remainingQty === undefined
      ? {}
      : { material: { ...outcome.material, givenQty: remainingQty } }),
    ...(earlierStock === undefined ? {} : { earlierStock }),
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
  const inProcess = await options.inProcessLeftOf(lot.lotId, options.signal);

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
    await checkInput(toLotOutcome(draft, code, lot, options), options),
    options,
  );

const lookupScan = async (
  client: Client,
  draft: ScanDraft,
  code: string,
  options: ScanLookupOptions,
): Promise<ScanOutcome> => {
  const { signal } = options;
  const exact = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { lotNo: code } }, signal }),
  );

  const exactLot = exact.items[0];
  if (exactLot !== undefined) return judgeLot(draft, code, exactLot, options);

  const lots = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { q: code } }, signal }),
  );

  if (lots.items.length > 1) return { kind: 'ambiguous', count: lots.items.length };

  const lot = lots.items[0];
  if (lot !== undefined) return judgeLot(draft, code, lot, options);

  const molds = await runRequest(() =>
    client.GET('/mdm/molds', { params: { query: { q: code } }, signal }),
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
  checkInput?: (lotId: number, signal?: AbortSignal) => Promise<InputCheckVerdict | null>;
  inProcessLeftOf?: (lotId: number, signal?: AbortSignal) => Promise<StockLeft | null>;
  signal?: AbortSignal;
}

export interface ScanLookupVariables extends ScanLookupOptions {
  draft: ScanDraft;
  code: string;
}

const withinScanTimeout = async <T>(look: (signal: AbortSignal) => Promise<T>): Promise<T> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new ScanTimeoutError());
      controller.abort();
      appendPopDiag(`pop-scan-timeout ms=${String(SCAN_TIMEOUT_MS)}`, new Date());
    }, SCAN_TIMEOUT_MS);
  });

  try {
    return await Promise.race([look(controller.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
};

export type ScanLookupResult = UseMutationResult<ScanOutcome, Error, ScanLookupVariables>;

export const useScanLookup = (): ScanLookupResult => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: ({ draft, code, ...options }: ScanLookupVariables) =>
      withinScanTimeout((signal) => lookupScan(client, draft, code, { ...options, signal })),
  });
};
