import type { LotHoldEventView, LotHoldView, LotStatusEventView } from './types';

export const HOLD_RELEASE_TRANSITIONS: readonly string[] = ['C7', 'C8'];

const MANUAL_RELEASE_REASONS: readonly string[] = [
  'RETEST_PASS',
  'RETEST_FAIL',
  'INVESTIGATION_CLEARED',
  'MANAGER_OVERRIDE',
];
const INSPECTION_WAIT_HOLD = 'INCOMING_INSPECTION_WAIT';
const STOCK_ADJUSTED_RELEASE = 'STOCK_ADJUSTED';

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

export const isManualRelease = (
  hold: Pick<
    LotHoldView,
    'lotHoldId' | 'reasonCode' | 'releasedAt' | 'releasedBy' | 'releaseReasonCode'
  >,
  entries: readonly LotTimelineEntry[],
): boolean => {
  if (hold.releasedAt === null) return false;
  for (const entry of entries) {
    if (
      entry.kind === 'status' &&
      entry.holds.some(
        (event) => event.lotHoldId === hold.lotHoldId && event.eventTypeCode === 'RELEASED',
      )
    )
      return HOLD_RELEASE_TRANSITIONS.includes(entry.event.transitionCode);
  }
  if (hold.releaseReasonCode === null) return false;
  if (MANUAL_RELEASE_REASONS.includes(hold.releaseReasonCode)) return true;
  return (
    hold.releasedBy !== null &&
    hold.reasonCode !== INSPECTION_WAIT_HOLD &&
    hold.releaseReasonCode !== STOCK_ADJUSTED_RELEASE
  );
};
