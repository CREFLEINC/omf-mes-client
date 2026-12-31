import type { components } from './generated/api';

export type ErrorItem = components['schemas']['ErrorItem'];

export interface WipQtyExceeded {
  remainingQty: number;
  producedQty: number;
  chainedQty?: number;
  adjustedQty?: number;
}

export interface RejectedLot {
  index: number;
  lotId: number;
  lotNo: string;
  reasonCode: string;
  inboundLotNo?: string | null;
  inboundLotStatusCode?: string | null;
  purchaseOrderNo?: string | null;
}

export interface ConflictBlocker {
  code: string;
  lineNo?: number;
  lotNo?: string;
}

export interface ConflictWarehouse {
  warehouseId: number;
  warehouseName: string;
  plantName: string;
}

export interface LineShiftOccupied {
  field: string;
  productionLineId?: number;
  planDate?: string;
  shiftId?: number;
  productionPlanId?: number;
  planNo?: string;
  productionOrderId?: number;
  productionOrderNo?: string;
  erpOrderNo?: string;
  otherField?: string;
}

export const LINE_SHIFT_OCCUPIED_CODE = 'LINE_SHIFT_OCCUPIED';

export const STATE_LOCKED_CODE = 'STATE_LOCKED';

export type ConflictCause = components['schemas']['ConflictResponse']['conflictCause'];

export type ApiError =
  | {
      kind: 'conflict';
      cause: ConflictCause;
      code?: string;
      message: string;
      currentLotStatusCode?: string;
      status?: number;
      blockers?: ConflictBlocker[];
      detail?: string;
      reasonCode?: string;
      warehouses?: ConflictWarehouse[];
      conflictingLotId?: number;
    }
  | {
      kind: 'stateLocked';
      errors: ErrorItem[];
      status?: number;
      rejectedLots?: RejectedLot[];
    }
  | {
      kind: 'validation';
      errors: ErrorItem[];
      status?: number;
      wipQty?: WipQtyExceeded;
    }
  | {
      kind: 'http';
      status: number;
      code?: string;
      message?: string;
      currentLotStatusCode?: string;
      detail?: string;
      lineShift?: LineShiftOccupied;
      itemIndex?: number;
      conflictingLotId?: number;
    }
  | { kind: 'network' };

export const NETWORK_ERROR: ApiError = { kind: 'network' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const CONFLICT_CAUSES: readonly ConflictCause[] = ['user', 'erpSync', 'workerLease'];

const isConflictCause = (value: unknown): value is ConflictCause =>
  typeof value === 'string' && CONFLICT_CAUSES.includes(value as ConflictCause);

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;

export const isUnauthenticated = (error: ApiError): boolean =>
  error.kind === 'http' && error.status === HTTP_UNAUTHORIZED;

export const isForbidden = (error: ApiError): boolean =>
  error.kind !== 'network' && error.status === HTTP_FORBIDDEN;

export const isTransientStatus = (status: number): boolean =>
  status >= 500 || status === 429 || status === 408;

const isErrorItem = (value: unknown): value is ErrorItem =>
  isRecord(value) &&
  (value.scope === 'field' || value.scope === 'screen') &&
  typeof value.code === 'string' &&
  typeof value.message === 'string';

const isWipQtyExceeded = (value: unknown): value is WipQtyExceeded =>
  isRecord(value) &&
  typeof value.remainingQty === 'number' &&
  typeof value.producedQty === 'number';

const isRejectedLot = (value: unknown): value is RejectedLot =>
  isRecord(value) &&
  typeof value.index === 'number' &&
  typeof value.lotId === 'number' &&
  typeof value.lotNo === 'string' &&
  typeof value.reasonCode === 'string';

const toConflictBlocker = (value: unknown): ConflictBlocker[] => {
  if (!isRecord(value) || typeof value.code !== 'string') return [];
  return [
    {
      code: value.code,
      ...(typeof value.lineNo === 'number' ? { lineNo: value.lineNo } : {}),
      ...(typeof value.lotNo === 'string' ? { lotNo: value.lotNo } : {}),
    },
  ];
};

const optionalNumber = <K extends string>(record: Record<string, unknown>, key: K) =>
  typeof record[key] === 'number' ? ({ [key]: record[key] } as Record<K, number>) : {};
const optionalString = <K extends string>(record: Record<string, unknown>, key: K) =>
  typeof record[key] === 'string' ? ({ [key]: record[key] } as Record<K, string>) : {};

const toLineShiftOccupied = (meta: unknown): LineShiftOccupied | undefined => {
  if (!isRecord(meta) || typeof meta.field !== 'string') return undefined;
  return {
    field: meta.field,
    ...optionalNumber(meta, 'productionLineId'),
    ...optionalString(meta, 'planDate'),
    ...optionalNumber(meta, 'shiftId'),
    ...optionalNumber(meta, 'productionPlanId'),
    ...optionalString(meta, 'planNo'),
    ...optionalNumber(meta, 'productionOrderId'),
    ...optionalString(meta, 'productionOrderNo'),
    ...optionalString(meta, 'erpOrderNo'),
    ...optionalString(meta, 'otherField'),
  };
};

const toConflictWarehouse = (value: unknown): ConflictWarehouse[] => {
  if (
    !isRecord(value) ||
    typeof value.warehouseId !== 'number' ||
    typeof value.warehouseName !== 'string' ||
    typeof value.plantName !== 'string'
  ) {
    return [];
  }
  return [
    {
      warehouseId: value.warehouseId,
      warehouseName: value.warehouseName,
      plantName: value.plantName,
    },
  ];
};

export const normalizeApiError = (status: number, body: unknown): ApiError => {
  const code = isRecord(body) && typeof body.code === 'string' ? body.code : undefined;
  const detail =
    isRecord(body) && typeof body.detail === 'string' && body.detail.trim() !== ''
      ? body.detail
      : undefined;
  const currentLotStatusCode =
    isRecord(body) &&
    typeof body.currentLotStatusCode === 'string' &&
    body.currentLotStatusCode.trim() !== ''
      ? body.currentLotStatusCode
      : undefined;

  const conflictingLot =
    status === 409 && isRecord(body) ? optionalNumber(body, 'conflictingLotId') : {};

  const lineShift =
    status === 409 && code === LINE_SHIFT_OCCUPIED_CODE && isRecord(body)
      ? toLineShiftOccupied(body.meta)
      : undefined;
  if (lineShift !== undefined && isRecord(body)) {
    return {
      kind: 'http',
      status,
      code: LINE_SHIFT_OCCUPIED_CODE,
      message: typeof body.message === 'string' ? body.message : '',
      lineShift,
    };
  }

  if (status === 409 && isRecord(body) && isConflictCause(body.conflictCause)) {
    return {
      kind: 'conflict',
      status,
      cause: body.conflictCause,
      ...(code === undefined ? {} : { code }),
      message: typeof body.message === 'string' ? body.message : '',
      ...(currentLotStatusCode === undefined ? {} : { currentLotStatusCode }),
      ...(Array.isArray(body.blockers)
        ? { blockers: body.blockers.flatMap(toConflictBlocker) }
        : {}),
      ...(detail === undefined ? {} : { detail }),
      ...(isRecord(body.meta) ? optionalString(body.meta, 'reasonCode') : {}),
      ...(Array.isArray(body.warehouses)
        ? { warehouses: body.warehouses.flatMap(toConflictWarehouse) }
        : {}),
      ...conflictingLot,
    };
  }

  if (status === HTTP_UNAUTHORIZED) {
    const firstError =
      isRecord(body) && Array.isArray(body.errors) && isErrorItem(body.errors[0])
        ? body.errors[0]
        : undefined;
    const message =
      isRecord(body) && typeof body.message === 'string' ? body.message : firstError?.message;
    const unauthorizedCode = code ?? firstError?.code;

    return {
      kind: 'http',
      status,
      ...(unauthorizedCode === undefined ? {} : { code: unauthorizedCode }),
      ...(message === undefined ? {} : { message }),
      ...(currentLotStatusCode === undefined ? {} : { currentLotStatusCode }),
    };
  }

  if (
    !isTransientStatus(status) &&
    isRecord(body) &&
    Array.isArray(body.errors) &&
    body.errors.every(isErrorItem)
  ) {
    const errors = body.errors;
    if (errors.length > 0) {
      if (!errors.some((error) => error.code === STATE_LOCKED_CODE)) {
        const meta = body.meta;
        return isWipQtyExceeded(meta)
          ? {
              kind: 'validation',
              status,
              errors,
              wipQty: {
                remainingQty: meta.remainingQty,
                producedQty: meta.producedQty,
                ...(typeof meta.chainedQty === 'number' ? { chainedQty: meta.chainedQty } : {}),
                ...(typeof meta.adjustedQty === 'number' ? { adjustedQty: meta.adjustedQty } : {}),
              },
            }
          : { kind: 'validation', status, errors };
      }

      const rejectedLots = Array.isArray(body.rejectedLots)
        ? body.rejectedLots.filter(isRejectedLot)
        : [];

      return rejectedLots.length === 0
        ? { kind: 'stateLocked', status, errors }
        : { kind: 'stateLocked', status, errors, rejectedLots };
    }
  }

  if (isRecord(body) && typeof body.message === 'string') {
    const itemIndex =
      isRecord(body.meta) && typeof body.meta.itemIndex === 'number'
        ? body.meta.itemIndex
        : undefined;
    return {
      kind: 'http',
      status,
      ...(code === undefined ? {} : { code }),
      message: body.message,
      ...(currentLotStatusCode === undefined ? {} : { currentLotStatusCode }),
      ...(status === 409 && detail !== undefined ? { detail } : {}),
      ...(itemIndex === undefined ? {} : { itemIndex }),
      ...conflictingLot,
    };
  }

  return {
    kind: 'http',
    status,
    ...(code === undefined ? {} : { code }),
    ...(currentLotStatusCode === undefined ? {} : { currentLotStatusCode }),
  };
};
