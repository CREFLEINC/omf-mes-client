import type { TraceLotPage, TraceLotRow, TraceMatchedBy, TraceStartMatch } from './types';

export const SCAN_CAP = 200;

export type ListMode = 'RECENT' | 'CONDITION' | 'SCAN';

export interface ListCondition {
  partnerId: number;
  from: string;
  to: string;
}

export interface EntrySource {
  matchedBy: TraceMatchedBy;
  label: string;
}

export interface ListEntry {
  row: TraceLotRow;
  source: EntrySource | null;
  serialNo: string | null;
}

export interface LotListState {
  mode: ListMode;
  condition: ListCondition | null;
  entries: ListEntry[];
}

export const initialListState: LotListState = { mode: 'RECENT', condition: null, entries: [] };

export const startCondition = (condition: ListCondition): LotListState => ({
  mode: 'CONDITION',
  condition,
  entries: [],
});

export const recentRows = (rows: readonly TraceLotRow[]): ListEntry[] =>
  rows.map((row) => ({ row, source: null, serialNo: null }));

export const conditionRows = (pages: readonly TraceLotPage[]): ListEntry[] => {
  const seen = new Set<number>();
  const out: ListEntry[] = [];
  for (const page of pages) {
    for (const row of page.items) {
      if (seen.has(row.lot.lotId)) continue;
      seen.add(row.lot.lotId);
      out.push({ row, source: null, serialNo: null });
    }
  }
  return out;
};

export type ScanNotice =
  | { kind: 'added'; added: number; label: string; matchedBy: TraceMatchedBy; selected: boolean }
  | { kind: 'existing'; label: string; matchedBy: TraceMatchedBy }
  | { kind: 'notFound' }
  | { kind: 'otherDirection'; label: string; lotId: number }
  | { kind: 'full'; skipped: number; label: string }
  | { kind: 'truncated'; added: number; label: string };

export interface ScanOutcome {
  state: LotListState;
  select: ListEntry | null;
  notice: ScanNotice;
}

export const applyScan = (
  state: LotListState,
  matches: readonly TraceStartMatch[],
): ScanOutcome => {
  if (matches.length === 0) return { state, select: null, notice: { kind: 'notFound' } };
  const usable = matches.filter((match) => !match.otherDirection);
  if (usable.length === 0) {
    const first = matches[0];
    return {
      state,
      select: null,
      notice: {
        kind: 'otherDirection',
        label: first?.label ?? '',
        lotId: first?.lots[0]?.lot.lotId ?? 0,
      },
    };
  }
  const head = usable[0] as TraceStartMatch;
  const label = head.label;

  const incoming: ListEntry[] = [];
  const incomingIds = new Set<number>();
  for (const match of usable) {
    for (const row of match.lots) {
      if (incomingIds.has(row.lot.lotId)) continue;
      incomingIds.add(row.lot.lotId);
      incoming.push({
        row,
        source: { matchedBy: match.matchedBy, label: match.label },
        serialNo: match.serialNo,
      });
    }
  }
  if (incoming.length === 0) return { state, select: null, notice: { kind: 'notFound' } };

  const base = state.mode === 'SCAN' ? state.entries : [];
  const baseIds = new Set(base.map((entry) => entry.row.lot.lotId));
  const fresh = incoming.filter((entry) => !baseIds.has(entry.row.lot.lotId));
  const room = Math.max(0, SCAN_CAP - base.length);
  const added = fresh.slice(0, room);
  const skipped = fresh.length - added.length;

  const serialOf = new Map(
    incoming
      .filter((entry) => entry.serialNo !== null)
      .map((entry) => [entry.row.lot.lotId, entry]),
  );
  const kept =
    serialOf.size === 0
      ? base
      : base.map((entry) => {
          const serial = serialOf.get(entry.row.lot.lotId);
          return serial === undefined
            ? entry
            : { ...entry, source: serial.source, serialNo: serial.serialNo };
        });
  const entries =
    added.length === 0 && kept === base && state.mode === 'SCAN' ? base : [...kept, ...added];
  const next: LotListState = { mode: 'SCAN', condition: null, entries };
  const find = (lotId: number) => entries.find((entry) => entry.row.lot.lotId === lotId) ?? null;

  const only = incoming.length === 1 ? (incoming[0] as ListEntry) : null;
  const select =
    only !== null
      ? find(only.row.lot.lotId)
      : added.length === 1 && skipped === 0
        ? find((added[0] as ListEntry).row.lot.lotId)
        : null;

  const notice: ScanNotice =
    skipped > 0
      ? { kind: 'full', skipped, label }
      : usable.some((match) => match.truncated)
        ? { kind: 'truncated', added: added.length, label }
        : added.length === 0
          ? { kind: 'existing', label, matchedBy: head.matchedBy }
          : {
              kind: 'added',
              added: added.length,
              label,
              matchedBy: head.matchedBy,
              selected: select !== null,
            };
  return { state: next, select, notice };
};
