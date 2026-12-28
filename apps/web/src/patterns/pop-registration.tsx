import {
  WAREHOUSE_HEADER,
  createIdempotencyKey,
  isTransientStatus,
  managedWarehousesOf,
  warehouseHeaderOf,
  type ApiClient,
  type ManagedWarehouse,
} from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router';

import { useApiClient } from './api-context';
import { popAccessKeys } from './pop-access';
import { PopIdentityProvider } from './pop-identity';
import {
  currentTerminalToken,
  discardStoredTerminalToken,
  setCandidateTerminalToken,
  writeTerminalToken,
} from './pop-terminal-token';
import { ApiRequestError, runRequest, toApiError } from './request';
import { usePopWarehouseReturn } from './pop-warehouse-return';
import { usePopWorkWarehouseId } from './pop-work-warehouse';
import { useWorkerSession } from './worker-session';
import { localName } from './master-name';
import { fetchAllPages } from './fetch-all-pages';

type Client = ApiClient['client'];

export interface VerifiedTerminal {
  terminalId: number;
  terminalCode: string;
  plantId: number;
  terminalTypeCode: string;
  equipmentCode: string | null;
  equipmentName: string | null;
  equipmentId: number | null;
  locationId: number | null;
  warehouseId?: number | null;
  warehouses?: readonly ManagedWarehouse[];
}

export interface TerminalProcessRow {
  processId: number;
  processName?: string;
  processNameVi?: string | null;
  canStartWork?: boolean;
  canCompleteWork?: boolean;
  canInputMaterial?: boolean;
  canInputResult?: boolean;
  canInspect?: boolean;
  canRegisterDowntime?: boolean;
  canPrintLabel?: boolean;
  canMoveStock?: boolean;
}

export type RegistrationPhase =
  'unregistered' | 'verifying' | 'verified' | 'preparing' | 'prepare-failed' | 'ready';

export type RegistrationFailure =
  | 'malformed'
  | 'rejected'
  | 'unreachable'
  | 'foreign'
  | 'wrong-type'
  | 'offline'
  | 'no-store'
  | 'queue-blocked';

export type FailureSource = 'stored' | 'entered';

export interface RegistrationState {
  phase: RegistrationPhase;
  failure: RegistrationFailure | null;
  failureSource: FailureSource;
  pendingCount: number;
  terminal: VerifiedTerminal | null;
  processes: readonly TerminalProcessRow[] | null;
  verifiedProcessNames: readonly string[] | null;
  verifiedWarehouse: VerifiedWarehouse | null;
}

export type VerifiedWarehouse =
  { kind: 'unset' } | { kind: 'unknown' } | { kind: 'set'; code: string; name: string | null };

export interface PopRegistration extends RegistrationState {
  verify: (token: string, source?: FailureSource) => Promise<void>;
  apply: () => Promise<void>;
  retryPrepare: () => Promise<void>;
  restart: () => void;
  refresh: () => Promise<void>;
}

const INITIAL: RegistrationState = {
  phase: 'unregistered',
  failure: null,
  failureSource: 'entered',
  pendingCount: 0,
  terminal: null,
  processes: null,
  verifiedProcessNames: null,
  verifiedWarehouse: null,
};

export const readTerminalIdFromToken = (token: string): number | null => {
  const parts = token.trim().split('.');

  const encoded = parts[1];

  if (encoded === undefined || encoded === '') return null;

  try {
    const base64 = encoded
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const payload: unknown = JSON.parse(atob(base64));

    if (typeof payload !== 'object' || payload === null) return null;

    const sub = (payload as { sub?: unknown }).sub;
    const parsed =
      typeof sub === 'number' ? sub : typeof sub === 'string' ? Number(sub) : Number.NaN;

    if (!Number.isSafeInteger(parsed) || parsed < 1) return null;

    return parsed;
  } catch {
    return null;
  }
};

const readPendingCount = async (): Promise<number> => {
  const pop = (globalThis as { pop?: { outbox?: { size?: () => Promise<number> } } }).pop;

  if (typeof pop?.outbox?.size !== 'function') return 0;

  try {
    return await pop.outbox.size();
  } catch {
    return 0;
  }
};

const failureOf = (error: unknown): RegistrationFailure => {
  const status = error instanceof ApiRequestError ? error.httpStatus : undefined;

  if (status === 403) return 'foreign';

  if (status !== undefined && isTransientStatus(status)) return 'unreachable';

  if (toApiError(error).kind === 'network') return 'unreachable';

  return 'rejected';
};

const DISCARDABLE_FAILURES: ReadonlySet<RegistrationFailure> = new Set([
  'malformed',
  'rejected',
  'foreign',
  'wrong-type',
]);

const fetchTerminal = (client: Client, terminalId: number): Promise<VerifiedTerminal> =>
  runRequest(() =>
    client.GET('/mdm/terminals/{terminalId}', { params: { path: { terminalId } } }),
  ).then((data) => ({
    terminalId: data.terminalId,
    terminalCode: data.terminalCode,
    plantId: data.plantId,
    terminalTypeCode: data.terminalTypeCode,
    equipmentId: data.equipmentId ?? null,
    equipmentCode: data.equipmentCode ?? null,
    equipmentName: localName(data.equipmentName, data.equipmentNameVi) ?? null,
    locationId: data.locationId ?? null,
    warehouseId: data.warehouseId ?? null,
    warehouses: managedWarehousesOf(data),
  }));

const fetchWarehouse = (client: Client, warehouseId: number | null): Promise<VerifiedWarehouse> =>
  warehouseId === null
    ? Promise.resolve({ kind: 'unset' })
    : fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/warehouses', {
            params: { query: { includeInactive: false, page, size } },
            headers: { [WAREHOUSE_HEADER]: warehouseHeaderOf(null) },
          }),
        ),
      )
        .then((data): VerifiedWarehouse => {
          const found = data.items.find((item) => item.warehouseId === warehouseId);
          return found === undefined
            ? { kind: 'unknown' }
            : { kind: 'set', code: found.warehouseCode, name: found.warehouseName };
        })
        .catch((): VerifiedWarehouse => ({ kind: 'unknown' }));

const fetchProcesses = (client: Client, terminalId: number): Promise<TerminalProcessRow[]> =>
  runRequest(() =>
    client.GET('/mdm/terminals/{terminalId}/processes', { params: { path: { terminalId } } }),
  ).then((data) => [...data.items]);

const confirmRegistration = async (client: Client, terminalId: number): Promise<void> => {
  const data = await runRequest(() =>
    client.POST('/mdm/terminals/{terminalId}:confirm-registration', {
      params: {
        path: { terminalId },
        header: { 'Idempotency-Key': createIdempotencyKey() },
      },
      body: {},
    }),
  );

  if (
    data.terminalId !== terminalId ||
    data.registrationStatusCode !== 'REGISTERED' ||
    !Number.isSafeInteger(data.tokenVersion) ||
    data.tokenVersion < 1 ||
    typeof data.registrationConfirmedAt !== 'string' ||
    data.registrationConfirmedAt === ''
  ) {
    throw new Error('단말 등록 완료 응답이 요청한 단말과 일치하지 않습니다.');
  }
};

const NO_WAREHOUSES: readonly ManagedWarehouse[] = [];

const PopRegistrationContext = createContext<PopRegistration | null>(null);

export const PopRegistrationProvider = ({ children }: { children: ReactNode }) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const session = useWorkerSession();
  const [state, setState] = useState<RegistrationState>(INITIAL);
  const [approved, setApproved] = useState<string | null>(null);
  const [registered, setRegistered] = useState<VerifiedTerminal | null>(null);

  const refreshSeq = useRef(0);

  const prepare = useCallback(
    async (terminal: VerifiedTerminal) => {
      refreshSeq.current += 1;
      setState((prev) => ({ ...prev, phase: 'preparing', failure: null }));

      try {
        await confirmRegistration(client, terminal.terminalId);
        queryClient.removeQueries({
          queryKey: popAccessKeys.terminal(terminal.terminalId),
          exact: true,
        });
        const processes = await fetchProcesses(client, terminal.terminalId);

        setRegistered(terminal);
        setState({
          phase: 'ready',
          failure: null,
          failureSource: 'entered',
          pendingCount: 0,
          terminal,
          processes,
          verifiedProcessNames: null,
          verifiedWarehouse: null,
        });
      } catch {
        setState((prev) => ({ ...prev, phase: 'prepare-failed', failure: null, terminal }));
      }
    },
    [client, queryClient],
  );

  const discardIfStored = useCallback(
    async (source: FailureSource, failure: RegistrationFailure): Promise<void> => {
      if (source !== 'stored') return;
      if (!DISCARDABLE_FAILURES.has(failure)) return;

      await discardStoredTerminalToken();
    },
    [],
  );

  const verify = useCallback(
    async (token: string, source: FailureSource = 'entered') => {
      const trimmed = token.trim();
      const terminalId = readTerminalIdFromToken(trimmed);

      setApproved(null);

      if (terminalId === null) {
        setState({ ...INITIAL, failure: 'malformed', failureSource: source });
        await discardIfStored(source, 'malformed');

        return;
      }

      if (!navigator.onLine) {
        setState({ ...INITIAL, failure: 'offline', failureSource: source });

        return;
      }

      setState({ ...INITIAL, phase: 'verifying' });
      setCandidateTerminalToken(trimmed);

      try {
        const terminal = await fetchTerminal(client, terminalId);

        if (terminal.terminalTypeCode !== 'POP') {
          setState({ ...INITIAL, failure: 'wrong-type', failureSource: source, terminal });
          await discardIfStored(source, 'wrong-type');

          return;
        }

        if (source === 'stored') {
          await prepare(terminal);
          return;
        }

        const verifiedProcessNames = await fetchProcesses(client, terminalId)
          .then((rows) =>
            rows.map(
              (row) => localName(row.processName, row.processNameVi) ?? String(row.processId),
            ),
          )
          .catch(() => null);

        const verifiedWarehouse = await fetchWarehouse(client, terminal.warehouseId ?? null);

        setApproved(trimmed);
        setState({
          ...INITIAL,
          phase: 'verified',
          terminal,
          verifiedProcessNames,
          verifiedWarehouse,
        });
      } catch (error) {
        const failure = failureOf(error);

        setState({ ...INITIAL, failure, failureSource: source });
        await discardIfStored(source, failure);
      } finally {
        setCandidateTerminalToken(null);
      }
    },
    [client, discardIfStored, prepare],
  );

  const apply = useCallback(async () => {
    const terminal = state.terminal;

    if (approved === null || terminal === null) return;

    const changesIdentity =
      registered !== null &&
      (registered.terminalId !== terminal.terminalId || registered.plantId !== terminal.plantId);

    if (changesIdentity) {
      const pending = await readPendingCount();

      if (pending > 0) {
        setState((prev) => ({ ...prev, failure: 'queue-blocked', pendingCount: pending }));

        return;
      }
    }

    const stored = await writeTerminalToken(approved, {
      allowMemoryOnly: import.meta.env.MODE === 'development',
    });

    if (!stored) {
      setState((prev) => ({ ...prev, failure: 'no-store' }));

      return;
    }

    setApproved(null);
    await prepare(terminal);
  }, [approved, prepare, registered, state.terminal]);

  const retryPrepare = useCallback(async () => {
    if (state.terminal === null) return;

    await prepare(state.terminal);
  }, [prepare, state.terminal]);

  const restart = useCallback(() => {
    refreshSeq.current += 1;
    setApproved(null);
    setCandidateTerminalToken(null);
    setState(INITIAL);
  }, []);

  const refresh = useCallback(async () => {
    const terminalId = state.phase === 'ready' ? (state.terminal?.terminalId ?? null) : null;

    if (terminalId === null || !navigator.onLine) return;

    refreshSeq.current += 1;
    const seq = refreshSeq.current;

    try {
      const [terminal, processes] = await Promise.all([
        fetchTerminal(client, terminalId),
        fetchProcesses(client, terminalId),
      ]);

      setState((prev) =>
        seq === refreshSeq.current &&
        prev.phase === 'ready' &&
        prev.terminal?.terminalId === terminalId
          ? { ...prev, terminal, processes }
          : prev,
      );
    } catch {}
  }, [client, state.phase, state.terminal?.terminalId]);

  const value = useMemo<PopRegistration>(
    () => ({ ...state, verify, apply, retryPrepare, restart, refresh }),
    [apply, refresh, restart, retryPrepare, state, verify],
  );

  const chosen = usePopWorkWarehouseId();
  const isReady = state.phase === 'ready';
  const managed = (isReady ? state.terminal?.warehouses : undefined) ?? NO_WAREHOUSES;
  const isManaged = managed.some((each) => each.warehouseId === chosen);
  const defaultWarehouseId = isReady ? (state.terminal?.warehouseId ?? null) : null;

  usePopWarehouseReturn({
    defaultId: !isReady ? undefined : managed.length > 1 ? defaultWarehouseId : null,
    isStale: isReady && chosen !== null && !isManaged,
    refresh,
  });

  return (
    <PopRegistrationContext.Provider value={value}>
      <PopIdentityProvider
        value={{
          terminalId: state.phase === 'ready' ? (state.terminal?.terminalId ?? null) : null,
          processes: state.phase === 'ready' ? state.processes : null,
          equipment:
            state.phase === 'ready' &&
            state.terminal !== null &&
            state.terminal.equipmentId !== null
              ? {
                  equipmentId: state.terminal.equipmentId,
                  equipmentCode: state.terminal.equipmentCode,
                  equipmentName: state.terminal.equipmentName,
                }
              : null,
          workerNo: session?.worker.workerNo ?? null,
          plantId: state.phase === 'ready' ? (state.terminal?.plantId ?? null) : null,
          warehouseId: isManaged ? chosen : defaultWarehouseId,
          defaultWarehouseId,
          warehouses: managed,
          terminalCode: state.phase === 'ready' ? (state.terminal?.terminalCode ?? null) : null,
        }}
      >
        {children}
      </PopIdentityProvider>
    </PopRegistrationContext.Provider>
  );
};

export const hasStoredTerminalToken = (): boolean => currentTerminalToken() !== null;

export const usePopRegistration = (): PopRegistration => {
  const value = useContext(PopRegistrationContext);

  if (value === null) {
    throw new Error('PopRegistrationProvider 안에서만 부를 수 있습니다.');
  }

  return value;
};

export const useRefreshPopTerminalOnScreenEntry = (): void => {
  const { pathname } = useLocation();
  const { refresh } = usePopRegistration();
  const latest = useRef(refresh);

  latest.current = refresh;

  useEffect(() => {
    void latest.current();
  }, [pathname]);
};
