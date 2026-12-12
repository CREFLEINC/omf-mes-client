import type { LotHoldEventView, LotStatusEventView } from './types';

export type LotTimelineEntry =
  | { kind: 'hold'; key: string; occurredAt: string; lotNo: string; event: LotHoldEventView }
  | {
      kind: 'status';
      key: string;
      occurredAt: string;
      lotNo: string;
      event: LotStatusEventView;
      holds: readonly LotHoldEventView[];
    };

export const holdEntry = (event: LotHoldEventView): LotTimelineEntry => ({
  kind: 'hold',
  key: `hold:${String(event.lotHoldId)}:${event.eventTypeCode}:${event.occurredAt}`,
  occurredAt: event.occurredAt,
  lotNo: event.lotNo,
  event,
});

export const statusEntry = (
  event: LotStatusEventView,
  holds: readonly LotHoldEventView[] = [],
): LotTimelineEntry => ({
  kind: 'status',
  key: `status:${String(event.lotStatusHistoryId)}`,
  occurredAt: event.changedAt,
  lotNo: event.lotNo,
  event,
  holds,
});

const sameKindOrder = (a: LotTimelineEntry, b: LotTimelineEntry): number => {
  if (a.kind === 'status' && b.kind === 'status') {
    return b.event.lotStatusHistoryId - a.event.lotStatusHistoryId;
  }
  if (a.kind === 'hold' && b.kind === 'hold') {
    const byHold = b.event.lotHoldId - a.event.lotHoldId;
    if (byHold !== 0) return byHold;
    if (a.event.eventTypeCode === b.event.eventTypeCode) return 0;
    return a.event.eventTypeCode === 'RELEASED' ? -1 : 1;
  }
  return 0;
};

const momentKey = (lotId: number, at: string): string => {
  const time = Date.parse(at);
  return `${String(lotId)}:${Number.isNaN(time) ? at : String(time)}`;
};

export const mergeTimeline = (
  holds: readonly LotHoldEventView[],
  statuses: readonly LotStatusEventView[],
): LotTimelineEntry[] => {
  const owners = new Map<string, LotStatusEventView>();
  for (const status of statuses) {
    const key = momentKey(status.lotId, status.changedAt);
    const owner = owners.get(key);
    if (owner === undefined || status.lotStatusHistoryId < owner.lotStatusHistoryId)
      owners.set(key, status);
  }
  const absorbed = new Map<number, LotHoldEventView[]>();
  const alone: LotHoldEventView[] = [];
  for (const hold of holds) {
    const owner = owners.get(momentKey(hold.lotId, hold.occurredAt));
    if (owner === undefined) {
      alone.push(hold);
      continue;
    }
    absorbed.set(owner.lotStatusHistoryId, [
      ...(absorbed.get(owner.lotStatusHistoryId) ?? []),
      hold,
    ]);
  }
  return [
    ...alone.map(holdEntry),
    ...statuses.map((status) => statusEntry(status, absorbed.get(status.lotStatusHistoryId))),
  ].sort((a, b) => {
    const diff = Date.parse(b.occurredAt) - Date.parse(a.occurredAt);
    if (diff !== 0) return diff;
    if (a.kind !== b.kind) return a.kind === 'status' ? -1 : 1;
    return sameKindOrder(a, b);
  });
};
