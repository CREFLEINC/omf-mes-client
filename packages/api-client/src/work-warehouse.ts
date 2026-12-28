import type { components } from './generated/api';

export const WAREHOUSE_HEADER = 'X-Warehouse-Id';
export const DEFAULT_WAREHOUSE = 'default';
export const WAREHOUSE_NOT_ASSIGNED_CODE = 'TERMINAL_WAREHOUSE_NOT_ASSIGNED';

export interface ManagedWarehouse {
  warehouseId: number;
  warehouseCode: string;
  warehouseName: string;
  warehouseTypeCode: string;
}

type Schemas = components['schemas'];

export type TerminalWithWarehouses = Schemas['Terminal'] & {
  warehouses?: ManagedWarehouse[];
};

export type TerminalCreateWithWarehouses = Schemas['TerminalCreate'] & { warehouseIds?: number[] };
export type TerminalUpdateWithWarehouses = Schemas['TerminalUpdate'] & { warehouseIds?: number[] };

export const managedWarehousesOf = (terminal: Schemas['Terminal'] | undefined) =>
  (terminal as TerminalWithWarehouses | undefined)?.warehouses ?? [];

export const warehouseHeaderOf = (warehouseId: number | null | undefined): string =>
  warehouseId == null ? DEFAULT_WAREHOUSE : String(warehouseId);

const readsTerminalItself = (url: string): boolean =>
  new URL(url).pathname.includes('/mdm/terminals/');

export const applyWarehouseHeader = (request: Request, chosenId: number | null): void => {
  const asked = request.headers.get(WAREHOUSE_HEADER);

  if (asked === DEFAULT_WAREHOUSE || readsTerminalItself(request.url)) {
    request.headers.delete(WAREHOUSE_HEADER);
    return;
  }

  if (asked === null && chosenId !== null) {
    request.headers.set(WAREHOUSE_HEADER, String(chosenId));
  }
};

export const wasWarehouseRefused = async (
  request: Request,
  response: Response,
  chosenId: number | null,
): Promise<boolean> => {
  if (response.status !== 403 || chosenId === null) return false;
  if (request.headers.get(WAREHOUSE_HEADER) !== String(chosenId)) return false;

  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { errors?: { code?: unknown }[] } | null;

  return body?.errors?.[0]?.code === WAREHOUSE_NOT_ASSIGNED_CODE;
};

interface Choice {
  warehouseId: number;
  workerNo: string | null;
}

const readChoice = (key: string): Choice | null => {
  try {
    const value = JSON.parse(
      globalThis.localStorage.getItem(key) ?? 'null',
    ) as Partial<Choice> | null;

    return value !== null && Number.isSafeInteger(value.warehouseId)
      ? { warehouseId: value.warehouseId as number, workerNo: value.workerNo ?? null }
      : null;
  } catch {
    return null;
  }
};

export interface WorkWarehouseStore {
  current: () => number | null;
  forNewWork: () => number | null;
  rememberDefault: (warehouseId: number | null) => void;
  choose: (warehouseId: number, workerNo: string | null) => void;
  clear: () => void;
  revoke: () => void;
  takeRevoked: () => boolean;
  startFor: (workerNo: string) => void;
  subscribe: (listener: () => void) => () => void;
}

const readDefault = (key: string): number | null => {
  try {
    const value = Number(globalThis.localStorage.getItem(key) ?? Number.NaN);

    return Number.isSafeInteger(value) ? value : null;
  } catch {
    return null;
  }
};

export const createWorkWarehouseStore = (key: string): WorkWarehouseStore => {
  const defaultKey = `${key}:default`;
  const listeners = new Set<() => void>();
  let choice = readChoice(key);
  let defaultId = readDefault(defaultKey);
  let isRevoked = false;

  const put = (next: Choice | null): void => {
    const isMoved = next?.warehouseId !== choice?.warehouseId;
    choice = next;

    try {
      if (next === null) globalThis.localStorage.removeItem(key);
      else globalThis.localStorage.setItem(key, JSON.stringify(next));
    } catch {}

    if (isMoved) for (const listener of [...listeners]) listener();
  };

  return {
    current: () => choice?.warehouseId ?? null,
    forNewWork: () => choice?.warehouseId ?? defaultId,
    rememberDefault: (warehouseId) => {
      if (warehouseId === defaultId) return;
      defaultId = warehouseId;

      try {
        if (warehouseId === null) globalThis.localStorage.removeItem(defaultKey);
        else globalThis.localStorage.setItem(defaultKey, String(warehouseId));
      } catch {}
    },
    choose: (warehouseId, workerNo) => {
      put({ warehouseId, workerNo });
    },
    clear: () => {
      if (choice !== null) put(null);
    },
    revoke: () => {
      if (choice === null) return;
      isRevoked = true;
      put(null);
    },
    takeRevoked: () => {
      const was = isRevoked;
      isRevoked = false;
      return was;
    },
    startFor: (workerNo) => {
      if (choice === null || choice.workerNo === workerNo) return;
      put(choice.workerNo === null ? { ...choice, workerNo } : null);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};
