import { messages } from '@omf-mes/i18n';

import type {
  ReplenishmentLastRun,
  ReplenishmentRun,
  ReplenishmentRunResultCode,
  ReplenishmentSettings,
} from './api-types';
import { runWhen } from './run-log-dialog';
import { formatDay, plantMinute } from './types';

const t = messages.productionWarehouseReplenishment;
const tu = t.runs;

const SKIPPED: readonly ReplenishmentRunResultCode[] = [
  'IN_PROGRESS',
  'NO_SOURCE_STOCK',
  'SOURCE_INACTIVE',
];

export const runSummary = (run: ReplenishmentRun): string => {
  if (run.status === 'FAILED') return tu.failed;
  if (run.checkedItemCount === 0) return tu.noItems;
  if (run.lines.length === 0) return `${tu.created(0)}, ${tu.allAbove}`;
  const parts = SKIPPED.map((code) => ({
    code,
    count: run.lines.filter((line) => line.resultCode === code).length,
  })).filter((part) => part.count > 0);
  const skipped = parts.reduce((sum, part) => sum + part.count, 0);
  const created = tu.created(run.createdRequestCount);
  return skipped === 0
    ? created
    : `${created}, ${tu.skipped(
        skipped,
        parts.map((part) => tu.skippedPart(t.runLog.results[part.code], part.count)).join(', '),
      )}`;
};

export const lastRunSummary = (last: ReplenishmentLastRun): string =>
  last.status === 'FAILED' ? tu.failed : tu.created(last.createdRequestCount);

export const lastRunWhen = (last: ReplenishmentLastRun): string =>
  last.finishedAt === null ? formatDay(last.runDate) : plantMinute(last.finishedAt);

type SettingsWarehouse = ReplenishmentSettings['warehouses'][number];

export const runsOfWarehouse = (
  runs: readonly ReplenishmentRun[] | undefined,
  warehouseId: number,
): ReplenishmentRun[] =>
  (runs ?? [])
    .filter((run) => run.productionWarehouseId === warehouseId)
    .sort((left, right) => right.runDate.localeCompare(left.runDate));

const withTrigger = (when: string, run: Pick<ReplenishmentRun, 'triggerCode'>): string =>
  run.triggerCode === 'MANUAL' ? `${when} · ${t.runLog.manualShort}` : when;

export const lastRunFacts = (
  row: SettingsWarehouse,
  runs: readonly ReplenishmentRun[] | undefined,
): { ran: boolean; when: string; result: string; failed: boolean } => {
  const [latest] = runsOfWarehouse(runs, row.warehouseId);
  if (latest !== undefined)
    return {
      ran: true,
      when: withTrigger(runWhen(latest), latest),
      result: runSummary(latest),
      failed: latest.status === 'FAILED',
    };
  const last = row.lastRun;
  if (last === null) return { ran: false, when: tu.never, result: t.common.none, failed: false };
  return {
    ran: true,
    when: withTrigger(lastRunWhen(last), last),
    result: lastRunSummary(last),
    failed: last.status === 'FAILED',
  };
};
