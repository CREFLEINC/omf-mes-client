/** 자동 보충 실행 결과를 한 줄 글로 — 표는 자동 보충 설정 탭(`run-time-panel.tsx`)에 있다. */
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

/** 건너뛴 결과(요청을 만들지 않은 줄) — 일부만 요청(`SHORTAGE`)은 요청을 만들었으니 건너뜀이 아니다. */
const SKIPPED: readonly ReplenishmentRunResultCode[] = [
  'IN_PROGRESS',
  'NO_SOURCE_STOCK',
  'SOURCE_INACTIVE',
];

/**
 * 마지막 실행 결과 한 줄(시안 「요청 1장, 건너뜀 2(진행 중 요청 있음 1, 자재 창고 재고 없음 1)」).
 * 기준 아래 품목이 없으면 「모든 관리 품목이 보충 시점 이상」.
 */
export const runSummary = (run: ReplenishmentRun): string => {
  if (run.status === 'FAILED') return tu.failed;
  /* 관리 품목이 하나도 없던 창고는 「모두 보충 시점 이상」이 아니다(G2 재확인). */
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

/** 실행 기록을 받지 못했을 때 설정 응답의 `lastRun` 으로 한 줄. */
export const lastRunSummary = (last: ReplenishmentLastRun): string =>
  last.status === 'FAILED' ? tu.failed : tu.created(last.createdRequestCount);

export const lastRunWhen = (last: ReplenishmentLastRun): string =>
  last.finishedAt === null ? formatDay(last.runDate) : plantMinute(last.finishedAt);

type SettingsWarehouse = ReplenishmentSettings['warehouses'][number];

/** 창고 하나의 실행 기록 — 최근 것부터. */
export const runsOfWarehouse = (
  runs: readonly ReplenishmentRun[] | undefined,
  warehouseId: number,
): ReplenishmentRun[] =>
  (runs ?? [])
    .filter((run) => run.productionWarehouseId === warehouseId)
    .sort((left, right) => right.runDate.localeCompare(left.runDate));

/** 지금 실행이면 일시 뒤에 「수동 실행 · 이름」을 한 줄로 붙인다. */
const withTrigger = (
  when: string,
  run: Pick<ReplenishmentRun, 'triggerCode' | 'triggeredByUserName'>,
): string =>
  run.triggerCode === 'MANUAL' ? `${when} · ${t.runLog.manual(run.triggeredByUserName)}` : when;

/**
 * 마지막 실행 · 결과 — 실행 기록(최근 7일)이 있으면 그 맨 앞 것, 받기 전이거나 없으면 설정 응답의 `lastRun`.
 */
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
