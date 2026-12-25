import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import { usePopIdentity } from '../../patterns/pop-identity';
import { puToast } from '../../patterns/pop-uniform';
import { useLabelPrinter } from '../pop-material-lot-label/label-printer';
import { useReissueReasons } from '../pop-material-lot-label/queries';
import { isInPeriod, type UnitPeriod } from '../pop-work-history/period';
import { toResultView } from './label-parts';
import {
  comparePrintOrder,
  familyKey,
  groupSplitLots,
  isRemainingParent,
  matchesSplitLot,
  needsReissueReason,
  packageGroupNotes,
  siblingIds,
  sortForPrint,
  useSplitMaterialLots,
  type LabelState,
  type PrintedPeriod,
  type SplitLotGroup,
} from './split-lots';
import { useSplitLabelPrint } from './split-print';

const t = messages.goodsIssueQr;

export type LabelOrder = 'newest' | 'oldest';

const DEFAULT_ORDER: Record<LabelState, LabelOrder> = { UNPRINTED: 'newest', PRINTED: 'newest' };

export const useSplitLabels = (partialText = t.result.partial) => {
  const { workerNo, plantId = null } = usePopIdentity();
  const printing = useSplitLabelPrint(workerNo);
  const isBusy = printing.isRunning;

  const [tab, setTab] = useState<LabelState>('UNPRINTED');
  const [period, setPeriod] = useState<PrintedPeriod>('week');
  const [dates, setDates] = useState<UnitPeriod | null>(null);
  const [order, setOrder] = useState<LabelOrder>(DEFAULT_ORDER.UNPRINTED);
  const [isOrderPicked, setOrderPicked] = useState(false);
  const [printedNote, setPrintedNote] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());

  const unprinted = useSplitMaterialLots(plantId, 'UNPRINTED', period);
  const printed = useSplitMaterialLots(
    tab === 'PRINTED' || query.trim() !== '' ? plantId : null,
    'PRINTED',
    tab === 'PRINTED' ? (dates ?? period) : period,
  );
  const current = tab === 'UNPRINTED' ? unprinted : printed;
  const other = tab === 'UNPRINTED' ? printed : unprinted;

  const printer = useLabelPrinter();

  const unprintedCount = unprinted.data?.unprintedCount ?? null;

  const keepsServerOrder = tab === 'PRINTED' && !isOrderPicked;
  const sorted = useMemo(
    () =>
      keepsServerOrder
        ? (current.data?.items ?? [])
        : [...(current.data?.items ?? [])].sort((left, right) =>
            order === 'oldest'
              ? comparePrintOrder(left, right)
              : right.splitAt.localeCompare(left.splitAt) || comparePrintOrder(left, right),
          ),
    [current.data, order, keepsServerOrder],
  );
  const rows = useMemo(
    () =>
      sorted.filter(
        (lot) =>
          matchesSplitLot(lot, query) && (tab === 'PRINTED' || isInPeriod(lot.splitAt, dates)),
      ),
    [sorted, query, tab, dates],
  );
  const groups = useMemo(() => groupSplitLots(rows), [rows]);
  const packageNotes = useMemo(() => packageGroupNotes(sorted, formatQty), [sorted]);
  const lotById = useMemo(
    () => new Map((current.data?.items ?? []).map((lot) => [lot.lotId, lot] as const)),
    [current.data],
  );
  const chosen = [...selected].flatMap((lotId) => {
    const lot = lotById.get(lotId);

    return lot === undefined ? [] : [lot];
  });
  const chosenNeedingReason = chosen.filter(needsReissueReason);
  const needsReason = chosenNeedingReason.length > 0;
  const asksReason = needsReason || (tab === 'PRINTED' && chosen.length > 0);
  const reasons = useReissueReasons(asksReason);
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const allOn = rows.length > 0 && rows.every((lot) => selected.has(lot.lotId));

  const [revealKey, setRevealKey] = useState<string | null>(null);

  const chooseTab = (next: LabelState, keepQuery = false): void => {
    setTab(next);
    setDates(null);
    setOrder(DEFAULT_ORDER[next]);
    setOrderPicked(false);
    setPrintedNote(null);
    setSelected(new Set());
    setScanError(null);
    if (!keepQuery) setQuery('');
  };

  const toggle = (lotId: number): void => {
    const lot = lotById.get(lotId);
    const pair =
      tab === 'UNPRINTED' && lot !== undefined
        ? siblingIds(current.data?.items ?? [], lot)
        : [lotId];

    setSelected((previous) => {
      const next = new Set(previous);

      if (next.has(lotId)) next.delete(lotId);
      else for (const id of pair) next.add(id);

      return next;
    });
  };

  const setGroupPicked = (group: SplitLotGroup, on: boolean): void => {
    setSelected((previous) => {
      const next = new Set(previous);

      for (const { lotId } of group.lots) {
        if (on) next.add(lotId);
        else next.delete(lotId);
      }

      return next;
    });
  };

  const selectAll = (on: boolean): void => {
    setSelected(on ? new Set(rows.map((lot) => lot.lotId)) : new Set());
  };

  const submitScan = (value: string): void => {
    const code = value.trim();
    const matching = sorted.filter((lot) => matchesSplitLot(lot, code));

    if (
      tab === 'UNPRINTED' &&
      matching.length > 0 &&
      !matching.some((lot) => isInPeriod(lot.splitAt, dates))
    )
      setDates(null);

    const exact = matching.filter((lot) => lot.lotNo === code);

    if (exact.length === 1 && exact[0] !== undefined) {
      const lot = exact[0];

      toggle(lot.lotId);
      setQuery('');
      setRevealKey(familyKey(lot));
      return;
    }

    const isNowhere =
      matching.length === 0 &&
      other.data !== undefined &&
      !other.data.items.some((lot) => matchesSplitLot(lot, code));

    if (isNowhere) {
      setQuery('');
      setScanError(t.search.notFound(code));
    }
  };

  const printList = sortForPrint(chosen);

  const startPrint = async (reasonCode: string | null): Promise<void> => {
    const lots = printList;
    const isReprint = tab === 'PRINTED';

    const results = await printing.run(lots, {
      printerName: printer.printerName,
      shellPrinterName: printer.shellPrinterName,
      reissueReasonCode: reasonCode,
    });

    setSelected(new Set());
    const remainingPrinted = results.filter(
      (each) =>
        each.outcome === 'printed' &&
        lots.some((lot) => lot.lotId === each.lotId && isRemainingParent(lot)),
    );
    const besideCount = remainingPrinted.filter((each) => each.isRemainingSheet === true).length;
    const replaceCount = remainingPrinted.length - besideCount;
    const result = toResultView(
      results,
      isReprint ? t.result.reprinted : t.result.printed,
      partialText,
    );
    const view = isReprint
      ? result
      : {
          ...result,
          text:
            result.text +
            (replaceCount > 0 ? t.result.remainingHint(replaceCount) : '') +
            (besideCount > 0 ? t.result.remainingBesideHint(besideCount) : ''),
        };

    if (view.tone === 'ok' && !isReprint) setPrintedNote(view.text);
    else {
      setPrintedNote(null);
      puToast(view.text, view.tone);
    }
  };

  const isPrintedTab = tab === 'PRINTED';
  const searchElsewhere =
    query.trim() === ''
      ? undefined
      : (other.data?.items ?? []).find((lot) => matchesSplitLot(lot, query));

  return {
    workerNo,
    plantId,
    printer,
    isBusy,
    progress: printing.progress,
    tab,
    isPrintedTab,
    chooseTab,
    period,
    dates,
    changeDates: (next: UnitPeriod | null): void => {
      setDates(next);
      setSelected(new Set());
    },
    changePeriod: (next: PrintedPeriod): void => {
      setPeriod(next);
      setSelected(new Set());
    },
    order,
    changeOrder: (next: LabelOrder): void => {
      setOrder(next);
      setOrderPicked(true);
    },
    query,
    changeQuery: (value: string): void => {
      setQuery(value);
      setSelected(new Set());
      setScanError(null);
    },
    clearQuery: (): void => {
      setQuery('');
    },
    submitScan,
    scanError,
    current,
    unprintedCount,
    rows,
    groups,
    packageNotes,
    selected,
    chosen,
    printList,
    toggle,
    setGroupPicked,
    selectAll,
    allOn,
    canPrint,
    asksReason,
    needReasonCount: chosenNeedingReason.length,
    reasons,
    startPrint,
    printedNote,
    revealKey,
    searchElsewhere: searchElsewhere ?? null,
  };
};
