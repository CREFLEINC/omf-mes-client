import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopNavigation } from '../../patterns/pop-screen-nav';
import { useWorkerSession } from '../../patterns/worker-session';
import type { WorkStartEntryState } from '../work-start/entry-state';
import {
  useHeldItemCount,
  useInTransitItemCount,
  useMaterialStockCounts,
  useWarehouseStockSummary,
} from './queries';
import {
  DEFAULT_SHORTCUT_PATHS,
  DEFAULT_WAREHOUSE_SHORTCUT_PATHS,
  MAX_SHORTCUTS,
  readShortcutPaths,
  writeShortcutPaths,
} from './shortcuts';

const t = messages.popChrome.home;

const STOCK_PATH = '/pop/stock';

const pad = (value: number) => String(value).padStart(2, '0');

const useClock = () => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} (${
    t.weekdays[now.getDay()] ?? ''
  }) ${pad(now.getHours())}:${pad(now.getMinutes())}`;
};

export const useStockFigures = (warehouseId: number) => {
  const { plantId = null, warehouses = [] } = usePopIdentity();
  const isProductionWarehouse = warehouses.some(
    (each) => each.warehouseId === warehouseId && each.warehouseTypeCode === 'PRODUCTION',
  );
  const stock = useWarehouseStockSummary(warehouseId);
  const held = useHeldItemCount(warehouseId);
  const inTransit = useInTransitItemCount(warehouseId, isProductionWarehouse);
  const material = useMaterialStockCounts(plantId, warehouseId);
  const summary = stock.isError ? undefined : stock.data;
  const counts = material.isError ? undefined : material.data;
  const rows = [
    { key: 'short', label: t.stockRequestShort, count: counts?.requestShort, tone: 'is-bad' },
    {
      key: 'held',
      label: t.stockHeld,
      count: held.isError ? undefined : held.data,
      tone: 'is-warn',
    },
    {
      key: 'incoming',
      label: t.stockIncoming,
      count: !isProductionWarehouse
        ? counts?.incoming
        : inTransit.isError
          ? undefined
          : inTransit.data,
      tone: null,
    },
  ];

  return {
    summary,
    rows,
    isError: stock.isError || held.isError || inTransit.isError || material.isError,
  };
};

export const useHome = () => {
  const { workerNo, warehouseId = null } = usePopIdentity();
  const session = useWorkerSession();
  const { access, workCounts, pending, go, screenPathOf } = usePopNavigation();
  const isWarehouse = warehouseId !== null;
  const navigate = useNavigate();
  const clock = useClock();
  const [pickedPaths, setPickedPaths] = useState<string[] | null>(readShortcutPaths);
  const workerName =
    session !== null && session.worker.workerNo === workerNo ? session.worker.workerName : null;
  const paths =
    pickedPaths ?? (isWarehouse ? DEFAULT_WAREHOUSE_SHORTCUT_PATHS : DEFAULT_SHORTCUT_PATHS);
  const shortcuts = [...new Set(paths.map(screenPathOf))]
    .flatMap((path) => {
      const screen = access.screens.find((candidate) => candidate.path === path);
      return screen === undefined ? [] : [screen];
    })
    .slice(0, MAX_SHORTCUTS);
  const stockScreen = access.screens.find((screen) => screen.path === STOCK_PATH) ?? null;
  const workStart = access.screens.find((screen) => screen.path === '/pop/work-start') ?? null;
  const isLocked = workerNo === null;

  return {
    access,
    clock,
    go,
    isLocked,
    isWarehouse,
    name: workerName ?? workerNo ?? '',
    openWorkOrder:
      workStart === null || isLocked
        ? null
        : (workOrderId: number, allEquipment: boolean, isEmergency: boolean): void => {
            const state: WorkStartEntryState = { workOrderId, allEquipment };
            void navigate(isEmergency ? `${workStart.path}?type=emergency` : workStart.path, {
              state,
            });
          },
    pending,
    savePaths: (next: string[] | null): void => {
      setPickedPaths(next);
      writeShortcutPaths(next);
    },
    shortcuts,
    stockScreen,
    warehouseId,
    workCounts,
  };
};
