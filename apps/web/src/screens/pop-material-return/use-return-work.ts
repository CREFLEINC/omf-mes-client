import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { usePopIdentity } from '../../patterns/pop-identity';
import { toApiError } from '../../patterns/request';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { useReturnLabelPrint, type ReturnLabelLot } from '../../patterns/return-label-print';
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

const lookupErrorOf = (error: ApiError, lotNo: string): string => {
  const t = words().pop;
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
  const [lines, setLines] = useState<ReturnLine[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [freshLotId, setFreshLotId] = useState<number | null>(null);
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

  const isBusy = lookup.isPending || receive.isPending;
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

  const putLines = (added: readonly ReturnLine[]): void => {
    let next = { lines, selected };

    for (const line of added) next = addLine(next.lines, line);
    setLines(next.lines);
    setSelected(next.selected);
  };

  const submitScan = (value: string): void => {
    const lotNo = value.trim();
    if (lotNo === '' || isBusy) return;

    setScanText('');
    setError(null);
    setNotice(null);
    lookup.mutate(lotNo, {
      onSuccess: (found) => {
        const line = lineOf(found);
        if (line.qtyText !== '' && !lines.some((each) => each.lotId === line.lotId)) {
          setFreshLotId(line.lotId);
        }
        putLines([line]);
      },
      onError: (cause) => {
        setError(lookupErrorOf(toApiError(cause), lotNo));
      },
    });
  };

  const changeQtyAt = (index: number, text: string): void => {
    setLines((all) => all.map((line, at) => (at === index ? { ...line, qtyText: text } : line)));
    setError(null);
  };

  const clearAll = (): void => {
    setLines([]);
    setSelected(null);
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
          if (index !== null && index < lines.length) setSelected(index);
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
    isLooking: lookup.isPending,
    isSubmitting: receive.isPending,
    isSubmittable,
    scanText,
    changeScan: (value: string): void => {
      setScanText(value);
      setError(null);
    },
    submitScan,
    lines,
    selected,
    select: setSelected,
    current,
    currentProblem,
    freshLotId,
    setFreshLotId,
    changeQtyAt,
    putLines: (added: readonly ReturnLine[]): void => {
      setError(null);
      setNotice(null);
      putLines(added);
    },
    remove: (index: number): void => {
      const next = removeLine(lines, index, selected);
      setLines(next.lines);
      setSelected(next.selected);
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
