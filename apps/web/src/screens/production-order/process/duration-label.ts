import { messages } from '@omf-mes/i18n';

const t = messages.erpWoMaster.cycleTime;

export function durationLabel(seconds: number | null | undefined): string {
  if (seconds === undefined) return '';
  if (seconds === null) return t.notSet;
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  return messages.erpWoMaster.common.seconds(
    seconds.toLocaleString(undefined, { maximumFractionDigits: 3 }),
  );
}

export function cycleTimeLabel(cycle: { seconds: number; qty: number } | null | undefined): string {
  if (cycle === undefined) return t.loading;
  if (cycle === null) return t.notSet;
  const number = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 6 });
  return t.value(number(cycle.seconds), cycle.qty === 1 ? '' : number(cycle.qty));
}
