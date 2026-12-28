import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopScanQueue } from '../../patterns/pop-scan-queue';
import { ScanTimeoutError } from '../../patterns/pop-scan-timeout';
import { toApiError } from '../../patterns/request';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { useReturnLabelPrint, type ReturnLabelLot } from './return-label-print';
import { useLabelPrinter } from '../pop-material-lot-label/label-printer';
import type { LabelOutcome } from './label-dialog';
import {
  addLine,
  canSubmit,
  lineIndexOfField,
  lineOf,
  qtyProblemOf,
  relabelLotsOf,
  removeLine,
  type ReturnLine,
} from './lines';
import { useReceiveMaterialReturn } from './mutations';
import { drainMaterialReturns, pendingMaterialReturnCount } from './outbox';
import { useReturnLookup } from './queries';
import { returnReasonOf } from './reason';
import { relabelOutcomeOf } from './relabel-dialog';
import { doneTextOf, returnedLotsOf } from './result-text';

const words = () => messages.materialReturn;

interface Notice {
  tone: 'ok' | 'warn' | 'bad';
  text: string;
}

interface Board {
  lines: ReturnLine[];
  selected: number | null;
  freshLotId: number | null;
}

const EMPTY_BOARD: Board = { lines: [], selected: null, freshLotId: null };

const addLines = (board: Board, added: readonly ReturnLine[]): Board =>
  added.reduce<Board>((next, line) => ({ ...next, ...addLine(next.lines, line) }), board);

const addScanned = (board: Board, line: ReturnLine): Board => ({
  ...addLines(board, [line]),
  freshLotId:
    line.qtyText !== '' && !board.lines.some((each) => each.lotId === line.lotId)
      ? line.lotId
      : board.freshLotId,
});

const isLotRefusal = (cause: Error): boolean => {
  const error = toApiError(cause);
  if (isForbidden(error)) return false;

  return (error.kind !== 'network' && error.status === 404) || returnReasonOf(error) !== null;
};

const lookupErrorOf = (cause: Error, lotNo: string): string => {
  const t = words().pop;
  if (cause instanceof ScanTimeoutError) return messages.popUniform.scan.timedOut;
  const error = toApiError(cause);
  if (isForbidden(error)) return t.forbidden;
  if (error.kind !== 'network' && error.status === 404) return t.notFound(lotNo);

  return returnReasonOf(error) ?? t.lookupFailed;
};

const rejectedLineOf = (error: ApiError): number | null =>
  error.kind === 'validation' || error.kind === 'stateLocked'
    ? (error.errors.map((item) => lineIndexOfField(item.field)).find((index) => index !== null) ??
      null)
    : null;

export const useReturnWork = () => {
  const t = words().pop;
  const { client } = useApiClient();
  const { workerNo, plantId = null, warehouseId: terminalWarehouseId = null } = usePopIdentity();

  const printer = useLabelPrinter();

  const lookup = useReturnLookup();
  const receive = useReceiveMaterialReturn();

  const [scanText, setScanText] = useState('');
  const [board, setBoard] = useState<Board>(EMPTY_BOARD);
  const { lines, selected, freshLotId } = board;
  const select = (index: number): void => {
    setBoard((prev) => ({ ...prev, selected: index }));
  };
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [labelLots, setLabelLots] = useState<{ lotId: number; qty: number }[] | null>(null);
  const [pendingCount, setPendingCount] = useState(pendingMaterialReturnCount);
  /** 받은 수량이 생산 POP 반납 라벨과 다른 LOT(#2772) — 미발행 라벨 창이 닫힌 뒤 띄운다. */
  const [relabel, setRelabel] = useState<{
    lots: ReturnLabelLot[];
    uomCodes: ReadonlyMap<number, string>;
  } | null>(null);
  const relabelPrint = useReturnLabelPrint(workerNo, plantId);

  const scans = usePopScanQueue({
    lookup,
    isTyping: scanText !== '',
    onStart: () => {
      setError(null);
      setNotice(null);
    },
    onFound: (found) => {
      setBoard((prev) => addScanned(prev, lineOf(found)));

      return true;
    },
    onFailed: (cause, lotNo) => {
      setError(lookupErrorOf(cause, lotNo));
    },
    stopsQueue: (cause) => !isLotRefusal(cause),
  });

  const isBusy = scans.isWorking || receive.isPending;
  useHoldWarehouse('running', isBusy);
  useHoldWarehouse('unsaved', lines.length > 0);
  const current = selected === null ? null : (lines[selected] ?? null);
  const currentProblem = current === null ? null : qtyProblemOf(current);
  const isSubmittable = canSubmit(lines) && workerNo !== null && !isBusy;

  const drain = useCallback(() => {
    if (pendingMaterialReturnCount() === 0) return;
    void drainMaterialReturns(client)
      .then((result) => {
        setPendingCount(pendingMaterialReturnCount());
        if (result.lastRejection !== null) {
          const reason = returnReasonOf(result.lastRejection);
          setNotice({
            tone: 'bad',
            text: reason === null ? words().pop.rejectedNoReason : words().pop.rejected(reason),
          });
        }
      })
      .catch(() => {
        setPendingCount(pendingMaterialReturnCount());
      });
  }, [client]);

  useEffect(() => {
    if (globalThis.navigator.onLine) drain();
    globalThis.addEventListener('online', drain);
    return () => {
      globalThis.removeEventListener('online', drain);
    };
  }, [drain]);

  const submitScan = (value: string): void => {
    const lotNo = value.trim();
    if (lotNo === '' || receive.isPending) return;

    setScanText('');
    scans.enqueue(lotNo);
  };

  const changeQtyAt = (index: number, text: string): void => {
    setBoard((prev) => ({
      ...prev,
      lines: prev.lines.map((line, at) => (at === index ? { ...line, qtyText: text } : line)),
    }));
    setError(null);
  };

  const clearAll = (): void => {
    setBoard(EMPTY_BOARD);
    setError(null);
  };

  const submit = (): void => {
    if (!isSubmittable || workerNo === null) return;

    setError(null);
    setNotice(null);
    const sent = lines;
    receive.mutate(
      { lines: sent, workerNo },
      {
        onSuccess: (outcome) => {
          clearAll();
          setScanText('');
          if (outcome.kind === 'queued') {
            setPendingCount(pendingMaterialReturnCount());
            setNotice({ tone: 'warn', text: t.queued });
            return;
          }
          const resultLines = outcome.result.lines ?? [];
          const returned = returnedLotsOf(resultLines);
          const count = returned.length || sent.length;
          setNotice({ tone: 'ok', text: doneTextOf(sent, resultLines, count) });
          const unprinted = returned
            .filter((lot) => lot.labelUnprinted)
            .map((lot) => ({ lotId: lot.lotId, qty: lot.qty }));
          if (unprinted.length > 0) setLabelLots(unprinted);
          const unprintedIds = new Set(unprinted.map((lot) => lot.lotId));
          const changed = relabelLotsOf(sent, returned).filter(
            (lot) => !unprintedIds.has(lot.lotId),
          );
          if (changed.length > 0) {
            setRelabel({
              lots: changed,
              uomCodes: new Map(sent.map((line) => [line.lotId, line.uomCode])),
            });
          }
        },
        onError: (cause) => {
          const apiError = toApiError(cause);
          if (isForbidden(apiError)) {
            setError(t.forbidden);
            return;
          }
          const index = rejectedLineOf(apiError);
          if (index !== null && index < lines.length) select(index);
          setError(
            returnReasonOf(apiError, (at) => (at === null ? '' : (sent[at]?.uomCode ?? ''))) ??
              t.submitFailed,
          );
        },
      },
    );
  };

  const printRelabel = async (): Promise<void> => {
    if (relabel === null) return;
    const r = words().relabel;
    const outcome = relabelOutcomeOf(await relabelPrint.print(relabel.lots));
    setRelabel(null);
    if (outcome.kind === 'printed') setNotice({ tone: 'ok', text: r.printed(outcome.count) });
    if (outcome.kind === 'failed') {
      setNotice({
        tone: 'bad',
        text: outcome.reason === null ? r.failedNoReason : r.failed(outcome.reason),
      });
    }
  };

  const finishLabels = (outcome: LabelOutcome): void => {
    const l = words().label;
    setLabelLots(null);
    if (outcome.kind === 'printed') setNotice({ tone: 'ok', text: l.printed(outcome.count) });
    if (outcome.kind === 'failed') {
      setNotice({
        tone: 'bad',
        text: outcome.reason === null ? l.failedNoReason : l.failed(outcome.reason),
      });
    }
  };

  return {
    workerNo,
    plantId,
    printer,
    terminalWarehouseId,
    isBusy,
    isLooking: scans.isWorking,
    waitingCount: scans.waitingCount,
    missedCodes: scans.missedCodes,
    dismissMissed: scans.dismissMissed,
    isSubmitting: receive.isPending,
    isSubmittable,
    scanText,
    changeScan: (value: string): void => {
      setScanText(value);
      if (!scans.isWorking) setError(null);
    },
    submitScan,
    lines,
    selected,
    select,
    current,
    currentProblem,
    freshLotId,
    setFreshLotId: (lotId: number | null): void => {
      setBoard((prev) => ({ ...prev, freshLotId: lotId }));
    },
    changeQtyAt,
    putLines: (added: readonly ReturnLine[]): void => {
      setError(null);
      setNotice(null);
      setBoard((prev) => addLines(prev, added));
    },
    remove: (index: number): void => {
      setBoard((prev) => ({ ...prev, ...removeLine(prev.lines, index, prev.selected) }));
    },
    clearAll,
    submit,
    error,
    setError,
    notice,
    pendingCount,
    labelLots,
    finishLabels,
    relabel,
    isRelabeling: relabelPrint.isPrinting,
    printRelabel,
    skipRelabel: (): void => {
      setRelabel(null);
    },
  };
};
