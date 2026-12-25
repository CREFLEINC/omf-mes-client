import { useToast } from '@crefle/web-ui';
import type { ManagedWarehouse } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { ConfirmDialog } from './confirm-dialog';
import { deviceTokenKey } from './load-failure';
import { terminalWarehousesKey } from './terminal-warehouse';
import { thisTerminalKey, useTerminalWarehouses } from './this-terminal';
import { useWorkWarehouseId, workWarehouse } from './work-warehouse';
import { useWorkerSession } from './worker-session';

const t = messages.common.shell.warehouseSwitch;

export interface WarehouseChoice {
  managed: ManagedWarehouse[];
  currentId: number | null;
  change: (warehouseId: number) => void;
}

export const useWarehouseChoice = (): WarehouseChoice => {
  const { managed, defaultId } = useTerminalWarehouses();
  const chosenId = useWorkWarehouseId();
  const { worker } = useWorkerSession();

  return {
    managed,
    currentId: chosenId ?? defaultId,
    change: (warehouseId) => {
      if (warehouseId === defaultId) workWarehouse.clear();
      else workWarehouse.choose(warehouseId, worker?.workerNo ?? null);
    },
  };
};

const KEPT_KEYS: readonly (readonly unknown[])[] = [
  thisTerminalKey(null).slice(0, 2),
  terminalWarehousesKey,
  deviceTokenKey,
  ['mobile-release'],
];

const isKept = (queryKey: readonly unknown[]): boolean =>
  KEPT_KEYS.some((kept) => kept.every((part, index) => queryKey[index] === part));

export const WorkWarehouseWatch = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const { show } = useToast();
  const { isLoaded, managed, defaultId } = useTerminalWarehouses();
  const chosenId = useWorkWarehouseId();
  const shownId = useRef(chosenId);
  const leave = useRef(() => {});
  leave.current = () => {
    if (pathname !== '/') void navigate('/screens', { replace: true });
  };
  const isStale =
    isLoaded && chosenId !== null && !managed.some((each) => each.warehouseId === chosenId);

  useEffect(() => {
    if (isLoaded) workWarehouse.rememberDefault(managed.length > 1 ? defaultId : null);
  }, [defaultId, isLoaded, managed]);

  useEffect(() => {
    if (isStale) workWarehouse.revoke();
  }, [isStale]);

  useEffect(() => {
    if (shownId.current === chosenId) return;
    shownId.current = chosenId;
    void queryClient.resetQueries({ predicate: (query) => !isKept(query.queryKey) });

    if (!workWarehouse.takeRevoked()) return;
    show(t.returned);
    void queryClient.invalidateQueries({ queryKey: thisTerminalKey(null).slice(0, 2) });
    leave.current();
  }, [chosenId, queryClient, show]);

  return null;
};

export interface SwitchWarehouseDialogProps {
  to: ManagedWarehouse;
  scanned: 'lot' | 'location' | 'line';
  losesWork: boolean;
  onCancel: () => void;
  onProceed: () => void;
}

export const SwitchWarehouseDialog = ({
  to,
  scanned,
  losesWork,
  onCancel,
  onProceed,
}: SwitchWarehouseDialogProps) => (
  <ConfirmDialog
    open
    title={t.ask(to.warehouseCode)}
    cancelLabel={t.cancel}
    proceedLabel={t.proceed}
    onCancel={onCancel}
    onProceed={onProceed}
  >
    {t.why[scanned]}
    {losesWork ? <p className="confirm-dialog__loss">{messages.taskFlow.discard.body}</p> : null}
  </ConfirmDialog>
);
