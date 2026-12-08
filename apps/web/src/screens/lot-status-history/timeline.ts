import type { LotHoldEventView, LotStatusEventView } from './types';

/*
 * LOT 이력은 두 곳에 나뉘어 있다(omf-all-around#24).
 *
 * 보류 등록·해제는 보류 사건(`/quality/lot-hold-events`)에만 남고, 합격·불합격 같은 상태
 * 변경은 상태 변경이력(`/trace/lot-status-events`)에만 남는다. 어느 한쪽만 부르면 다른 쪽 사건이
 * 통째로 빠지므로 화면이 둘을 시간순으로 합친다.
 *
 * 보류가 LOT 상태를 바꾸면 양쪽에 한 줄씩 남는다 — 합격 판정 한 번이 「보류 해제」와 「상태 변경」 두 줄로 보여
 * 헷갈렸다(사용자 지시 2026-12-08). 같은 LOT · 같은 시각의 보류 사건은 상태 변경 줄이 품는다(`holds`) — 서버가
 * 두 기록을 한 트랜잭션에서 같은 시각(밀리초까지)으로 남긴다.
 */
export type LotTimelineEntry =
  | { kind: 'hold'; key: string; occurredAt: string; lotNo: string; event: LotHoldEventView }
  | {
      kind: 'status';
      key: string;
      occurredAt: string;
      lotNo: string;
      event: LotStatusEventView;
      /** 이 상태 변경과 함께 일어난 보류 등록 · 해제 — 따로 줄을 세우지 않고 변경 내용에 붙인다. */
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

/** 같은 종류·같은 시각의 순서 — 서버 정렬(시각 desc, 식별자 desc)과 같게 숫자로 가른다. */
const sameKindOrder = (a: LotTimelineEntry, b: LotTimelineEntry): number => {
  if (a.kind === 'status' && b.kind === 'status') {
    return b.event.lotStatusHistoryId - a.event.lotStatusHistoryId;
  }
  if (a.kind === 'hold' && b.kind === 'hold') {
    const byHold = b.event.lotHoldId - a.event.lotHoldId;
    if (byHold !== 0) return byHold;
    // 한 보류의 해제는 등록 뒤의 일이다 — 위(최신)에 둔다.
    if (a.event.eventTypeCode === b.event.eventTypeCode) return 0;
    return a.event.eventTypeCode === 'RELEASED' ? -1 : 1;
  }
  return 0;
};

/** 한 LOT 의 한 시각 — 보류 사건과 상태 변경을 짝짓는 열쇠. 시각을 못 읽으면 글자 그대로 견준다. */
const momentKey = (lotId: number, at: string): string => {
  const time = Date.parse(at);
  return `${String(lotId)}:${Number.isNaN(time) ? at : String(time)}`;
};

/**
 * 최신이 위. 같은 LOT · 같은 시각의 보류 사건은 상태 변경 줄이 품고 따로 세우지 않는다. 짝이 없는 보류 사건(LOT 등록 때
 * 걸린 수입검사 대기 보류처럼 상태 변경 기록이 없는 것)은 제 줄로 남는다. 그 시각의 상태 변경이 여럿이면 가장 먼저 남은
 * 것(식별자가 작은 것)이 품는다.
 */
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
