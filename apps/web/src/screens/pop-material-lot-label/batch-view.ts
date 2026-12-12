import { toIssueFailure, type IssueFailure } from './failure';
import type { BatchIssueHandle, IssueCommand, IssueRunResult } from './mutations';
import type { LabelLot } from './types';

export type RowStatus =
  | { kind: 'notSelected' }
  | { kind: 'waiting' }
  | { kind: 'running' }
  | { kind: 'printed' }
  | { kind: 'failed'; failure: IssueFailure }
  | { kind: 'stopped' }
  | { kind: 'alreadyIssued' };

export type BatchSnapshot = Pick<
  BatchIssueHandle,
  'order' | 'results' | 'skipped' | 'notRun' | 'currentLotId'
>;

export const rowStatusOf = (lotId: number, batch: BatchSnapshot): RowStatus => {
  if (!batch.order.includes(lotId)) return { kind: 'notSelected' };
  if (batch.currentLotId === lotId) return { kind: 'running' };
  if (batch.skipped.has(lotId)) return { kind: 'alreadyIssued' };
  if (batch.notRun.has(lotId)) return { kind: 'stopped' };

  const result = batch.results.get(lotId);

  if (result === undefined) return { kind: 'waiting' };
  if (result.isPrinted) return { kind: 'printed' };

  return { kind: 'failed', failure: toIssueFailure(result) ?? 'other' };
};

const RETRYABLE: ReadonlySet<IssueFailure> = new Set(['printFailed', 'other']);

export interface BatchSummary {
  total: number;
  printed: number;
  unfinished: number[];
  retryable: number[];
  headline: IssueFailure | 'stopped' | null;
}

export const summarize = (batch: BatchSnapshot): BatchSummary => {
  const unfinished: number[] = [];
  const retryable: number[] = [];
  let printed = 0;
  let headline: BatchSummary['headline'] = null;

  for (const lotId of batch.order) {
    const status = rowStatusOf(lotId, batch);

    if (status.kind === 'printed') {
      printed += 1;
    } else if (status.kind === 'failed') {
      unfinished.push(lotId);
      if (RETRYABLE.has(status.failure)) retryable.push(lotId);
      headline ??= status.failure;
    } else if (status.kind === 'stopped') {
      unfinished.push(lotId);
      retryable.push(lotId);
    }
  }

  if (headline === null && unfinished.length > 0) headline = 'stopped';

  return { total: batch.order.length, printed, unfinished, retryable, headline };
};

export const retryCommands = (
  lotIds: readonly number[],
  lots: ReadonlyMap<number, LabelLot>,
  results: ReadonlyMap<number, IssueRunResult>,
  base: Pick<IssueCommand, 'printerName' | 'shellPrinterName' | 'plantId'>,
  printFailureCode: string | null,
): { commands: IssueCommand[]; needsReason: number[] } => {
  const commands: IssueCommand[] = [];
  const needsReason: number[] = [];

  for (const lotId of lotIds) {
    const lot = lots.get(lotId);

    if (lot === undefined) continue;

    const previous = results.get(lotId);
    const isReissue =
      (previous?.issue !== null && previous?.issue !== undefined) || lot.lastIssue !== null;

    if (isReissue && printFailureCode === null) {
      needsReason.push(lotId);
      continue;
    }

    commands.push({
      ...base,
      lot,
      reissueReasonCode: isReissue ? printFailureCode : null,
      ...(isReissue ? {} : { verifyUnissued: true }),
    });
  }

  return { commands, needsReason };
};
