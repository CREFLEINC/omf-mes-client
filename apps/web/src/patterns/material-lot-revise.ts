import type {
  ApiClient,
  ApiError,
  MaterialLotDivided,
  MaterialLotRevise,
  MaterialLotTabRow,
  MaterialPackage,
} from '@omf-mes/api-client';

import { checkBatch, type BatchCheck, type BatchDraft } from './material-lot-batch';
import { runRequest } from './request';

type Client = ApiClient['client'];

export interface RevisableLot {
  lotQty: number;
  package: MaterialPackage | null;
}

const text = (value: number): string => String(value);

export const reviseDraftOf = (
  lot: RevisableLot,
  fallbackPackageUomId: number | null,
): BatchDraft => ({
  packageOn: lot.package !== null,
  packageUomId: lot.package?.uomId ?? fallbackPackageUomId,
  packageCount: lot.package === null ? '' : text(lot.package.count),
  qtyPerPackage: lot.package === null ? '' : text(lot.package.qtyPerPackage),
  lotQty: text(lot.lotQty),
  lotQtyEdited: lot.package === null,
  supplierLotNo: '',
  lotCount: '1',
});

export const checkRevise = (draft: BatchDraft, integerOnly: boolean): BatchCheck =>
  checkBatch({ ...draft, lotCount: '1' }, integerOnly);

export const toReviseBody = (check: BatchCheck): MaterialLotRevise | null => {
  if (!check.ok || check.lotQty === null) return null;

  return {
    qty: check.lotQty,
    package:
      check.package === null
        ? null
        : {
            uomId: check.package.uomId,
            count: check.package.count,
            qtyPerPackage: check.package.qtyPerPackage,
          },
  };
};

export const lotNoAfterRevise = (lotNo: string, qty: number | null): string | null => {
  const parts = lotNo.split('|');

  if (parts.length !== 5 || qty === null) return null;
  if (parts[1] === String(qty)) return lotNo;

  return [parts[0], String(qty), parts[2], parts[3], 'NNNN'].join('|');
};

export const reviseMaterialLot = async (
  client: Client,
  lotId: number,
  body: MaterialLotRevise,
  headers: { idempotencyKey: string; workerNo?: string | null },
): Promise<MaterialLotTabRow> =>
  runRequest(() =>
    client.POST('/logistics/material-lots/{lotId}:revise', {
      params: {
        path: { lotId },
        header: {
          'Idempotency-Key': headers.idempotencyKey,
          ...(headers.workerNo === undefined || headers.workerNo === null
            ? {}
            : { 'X-Worker-No': headers.workerNo }),
        },
      },
      body,
    }),
  );

export type ReviseRejection = 'alreadyPrinted' | 'stateLocked' | 'conflict' | 'other';

const codesOf = (error: ApiError): string[] => {
  if (error.kind === 'validation' || error.kind === 'stateLocked') {
    return error.errors.map((item) => item.code);
  }
  if (error.kind === 'http' && error.code !== undefined) return [error.code];

  return [];
};

export const reviseRejectionOf = (error: ApiError): ReviseRejection => {
  const codes = codesOf(error);

  if (codes.includes('ALREADY_PRINTED')) return 'alreadyPrinted';
  if (codes.includes('LOT_NO_CONFLICT')) return 'conflict';
  if (codes.includes('STATE_LOCKED') || error.kind === 'stateLocked') return 'stateLocked';

  return 'other';
};

export const MAX_DIVIDE_PIECES = 200;

export interface DividePlan {
  unit: number;
  full: number;
  rest: number;
  pieces: number;
}

export type DivideProblem = 'empty' | 'range' | 'decimals' | 'integer' | 'tooMany';

export type DivideCheck = { ok: true; plan: DividePlan } | { ok: false; problem: DivideProblem };

const SCALE = 1_000_000;

export const planDivide = (lotQty: number, text: string, integerOnly: boolean): DivideCheck => {
  const trimmed = text.trim();

  if (trimmed === '') return { ok: false, problem: 'empty' };

  const unit = Number(trimmed);

  if (!Number.isFinite(unit) || unit <= 0 || unit >= lotQty) return { ok: false, problem: 'range' };
  if ((trimmed.split('.')[1] ?? '').length > 6) return { ok: false, problem: 'decimals' };
  if (integerOnly && !Number.isInteger(unit)) return { ok: false, problem: 'integer' };

  const total = Math.round(lotQty * SCALE);
  const each = Math.round(unit * SCALE);
  const full = Math.floor(total / each);
  const rest = (total - full * each) / SCALE;
  const pieces = full + (rest > 0 ? 1 : 0);

  if (pieces > MAX_DIVIDE_PIECES) return { ok: false, problem: 'tooMany' };

  return { ok: true, plan: { unit, full, rest, pieces } };
};

export const divideMaterialLot = async (
  client: Client,
  lotId: number,
  lotQty: number,
  headers: { idempotencyKey: string; workerNo?: string | null },
): Promise<MaterialLotDivided> =>
  runRequest(() =>
    client.POST('/logistics/material-lots/{lotId}:divide', {
      params: {
        path: { lotId },
        header: {
          'Idempotency-Key': headers.idempotencyKey,
          ...(headers.workerNo === undefined || headers.workerNo === null
            ? {}
            : { 'X-Worker-No': headers.workerNo }),
        },
      },
      body: { lotQty },
    }),
  );
