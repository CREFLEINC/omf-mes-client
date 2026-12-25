import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { useAccessiblePopScreens } from '../../patterns/pop-access';
import { usePopIdentity } from '../../patterns/pop-identity';
import { LABEL_HUB_PATHS } from '../../patterns/pop-label-hub';
import { puToast } from '../../patterns/pop-uniform';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { useBundleLabelPrint } from '../goods-issue-qr/bundle-print';
import { bundleKeys, useGoodsIssueBundles } from '../goods-issue-qr/bundles';
import { toResultView } from '../goods-issue-qr/label-parts';
import type { LabelPrintResult } from '../goods-issue-qr/label-print-run';
import { splitLotKeys, useSplitMaterialLots, type LabelState } from '../goods-issue-qr/split-lots';
import { useSplitLabelPrint } from '../goods-issue-qr/split-print';
import {
  directLotKeys,
  findDirectLot,
  hasBatch,
  NO_DIRECT_LOT_FILTER,
  useDirectRegistrationLots,
} from '../pop-direct-lot-label/direct-lots';
import { useDirectLabelPrint } from '../pop-direct-lot-label/direct-print';
import { useLabelPrinter } from '../pop-material-lot-label/label-printer';
import { useReissueReasons } from '../pop-material-lot-label/queries';
import { useWarehouses } from '../pop-stock-inquiry/queries';
import { isInPeriod, recentWeek, type UnitPeriod } from '../pop-work-history/period';
import {
  findLabelByCode,
  isRemaining,
  LABEL_KINDS,
  labelTimeOf,
  matchesLabel,
  pickedTogether,
  printSourcesOf,
  sortLabels,
  toPrintLabels,
  type LabelKind,
  type LabelOrder,
} from './labels';

const t = messages.popLabelPrint;
const issueText = messages.goodsIssueQr;

export type LabelKindChoice = 'all' | LabelKind;

const NO_KEYS: ReadonlySet<string> = new Set();

const defaultOrderOf = (kind: LabelKindChoice): LabelOrder =>
  kind === 'direct' ? 'place' : 'newest';

export const usePcLabelPrint = (initialKind: LabelKindChoice) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const { workerNo, plantId = null, warehouseId: terminalWarehouseId = null } = usePopIdentity();
  const access = useAccessiblePopScreens();
  const canOpen = (path: string): boolean =>
    access.state === 'unknown' || access.screens.some((screen) => screen.path === path);
  const canIssue = canOpen(LABEL_HUB_PATHS.issue);
  const canDirect = canOpen(LABEL_HUB_PATHS.direct);
  const kinds = LABEL_KINDS.filter((each) => (each === 'direct' ? canDirect : canIssue));

  const [state, setState] = useState<LabelState>('UNPRINTED');
  const [kind, setKind] = useState<LabelKindChoice>(initialKind);
  const [order, setOrder] = useState<LabelOrder>(defaultOrderOf(initialKind));
  const [unprintedDates, setUnprintedDates] = useState<UnitPeriod | null>(null);
  const [printedDates, setPrintedDates] = useState<UnitPeriod>(recentWeek);
  const [chosenWarehouseId, setChosenWarehouseId] = useState<number | null>(null);
  const [batchNo, setBatchNo] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selected, setSelected] = useState(NO_KEYS);
  const [cursor, setCursor] = useState<string | null>(null);
  const [printedNote, setPrintedNote] = useState<string | null>(null);

  const isPrinted = state === 'PRINTED';
  const dates = isPrinted ? printedDates : unprintedDates;
  const warehouses = useWarehouses();
  const warehouseId = terminalWarehouseId ?? chosenWarehouseId;
  const plantWarehouses = (warehouses.data ?? []).filter((each) => each.plantId === plantId);
  const issuePlant = canIssue ? plantId : null;
  const directPlant = canDirect ? plantId : null;
  const directFilter = { ...NO_DIRECT_LOT_FILTER, warehouseId, batchNo };

  const unprinted = {
    split: useSplitMaterialLots(issuePlant, 'UNPRINTED', printedDates),
    bundle: useGoodsIssueBundles(issuePlant, 'UNPRINTED', printedDates),
    direct: useDirectRegistrationLots(directPlant, 'UNPRINTED', directFilter),
  };
  const isPrintedNeeded = isPrinted || query.trim() !== '';
  const printed = {
    split: useSplitMaterialLots(isPrintedNeeded ? issuePlant : null, 'PRINTED', printedDates),
    bundle: useGoodsIssueBundles(isPrintedNeeded ? issuePlant : null, 'PRINTED', printedDates),
    direct: useDirectRegistrationLots(
      isPrinted ? directPlant : null,
      'PRINTED',
      directFilter,
      true,
    ),
  };
  const current = isPrinted ? printed : unprinted;
  const other = isPrinted ? unprinted : printed;

  const all = useMemo(
    () =>
      toPrintLabels({
        split: current.split.data?.items ?? [],
        bundle: current.bundle.data?.items ?? [],
        direct: current.direct.data?.items ?? [],
      }),
    [current.split.data, current.bundle.data, current.direct.data],
  );
  const elsewhere = useMemo(
    () =>
      toPrintLabels({
        split: other.split.data?.items ?? [],
        bundle: other.bundle.data?.items ?? [],
        direct: other.direct.data?.items ?? [],
      }),
    [other.split.data, other.bundle.data, other.direct.data],
  );
  const inPeriod = useMemo(
    () => all.filter((label) => isInPeriod(labelTimeOf(label, isPrinted), dates)),
    [all, dates, isPrinted],
  );
  const rows = useMemo(
    () =>
      sortLabels(
        inPeriod.filter(
          (label) => (kind === 'all' || label.kind === kind) && matchesLabel(label, query),
        ),
        order,
        isPrinted,
      ),
    [inPeriod, kind, query, order, isPrinted],
  );
  const countOf = (each: LabelKindChoice): number =>
    each === 'all' ? inPeriod.length : inPeriod.filter((label) => label.kind === each).length;

  const shownKinds = kinds.filter((each) => kind === 'all' || each === kind);
  const failedKinds = shownKinds.filter((each) => current[each].isError);
  const chosen = all.filter((label) => selected.has(label.key));
  const reasonCount = chosen.filter((label) => label.needsReason).length;
  const reasons = useReissueReasons(reasonCount > 0);
  const printer = useLabelPrinter();
  const splitPrint = useSplitLabelPrint(workerNo);
  const bundlePrint = useBundleLabelPrint(workerNo);
  const directPrint = useDirectLabelPrint(workerNo);
  const [progressBase, setProgressBase] = useState<{ done: number; total: number } | null>(null);
  const runProgress = splitPrint.progress ?? bundlePrint.progress ?? directPrint.progress;
  const isBusy = progressBase !== null;
  useHoldWarehouse('running', isBusy);
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const isAllOn = rows.length > 0 && rows.every((label) => selected.has(label.key));

  const clearPicks = (): void => {
    setSelected(NO_KEYS);
    setCursor(null);
    setSearchError(null);
    setPrintedNote(null);
  };

  const refetch = (): void => {
    for (const each of kinds) void current[each].refetch();
  };

  const changeState = (next: LabelState, keepsQuery = false): void => {
    setState(next);
    clearPicks();
    if (!keepsQuery) setQuery('');
  };

  const changeKind = (next: LabelKindChoice): void => {
    setKind(next);
    setOrder(defaultOrderOf(next));
    clearPicks();
  };

  const changeDates = (next: UnitPeriod | null): void => {
    if (!isPrinted) setUnprintedDates(next);
    else if (next !== null) setPrintedDates(next);
    clearPicks();
  };

  const toggle = (key: string): void => {
    const label = all.find((each) => each.key === key);

    setCursor(key);
    if (isBusy || label === undefined) return;
    setSelected((previous) => {
      const next = new Set(previous);

      if (next.has(key)) next.delete(key);
      else for (const each of isPrinted ? [key] : pickedTogether(all, label)) next.add(each);

      return next;
    });
  };

  const submitSearch = async (): Promise<void> => {
    const code = query.trim();

    if (isBusy) return;
    if (code === '' || plantId === null) {
      refetch();
      return;
    }

    const found = findLabelByCode(all, code);

    if (found !== undefined) {
      if (kind !== 'all' && kind !== found.kind) setKind('all');
      if (!isInPeriod(labelTimeOf(found, isPrinted), dates)) setUnprintedDates(null);
      setSelected((previous) => {
        const next = new Set(previous);

        for (const each of isPrinted ? [found.key] : pickedTogether(all, found)) next.add(each);

        return next;
      });
      setCursor(found.key);
      setQuery('');
      setSearchError(null);
      return;
    }

    const isMatched = (each: (typeof all)[number]): boolean => matchesLabel(each, code);

    if (all.some(isMatched)) {
      if (!rows.some(isMatched)) {
        setKind('all');
        if (!isPrinted) setUnprintedDates(null);
      }
      return;
    }
    if (elsewhere.some(isMatched)) return;

    try {
      const direct = canDirect ? await findDirectLot(client, plantId, code) : null;
      const issuedOn = toPlantDateTimeParts(direct?.lot.labelIssue?.lastIssuedAt ?? '')?.date;

      if (direct !== null && direct.state === 'PRINTED' && issuedOn !== undefined) {
        setState('PRINTED');
        setKind('all');
        setBatchNo(null);
        setPrintedDates({ unit: 'custom', from: issuedOn, to: issuedOn });
        clearPicks();
        return;
      }
      if (canDirect && (await hasBatch(client, plantId, code, warehouseId))) {
        changeKind('direct');
        setBatchNo(code);
        setQuery('');
        return;
      }
      setSearchError(t.notFound(code));
    } catch {
      setSearchError(t.lookupFailed);
    }
    setQuery('');
  };

  const startPrint = async (reissueReasonCode: string | null): Promise<void> => {
    if (!canPrint) return;

    const sources = printSourcesOf(sortLabels(chosen, order, isPrinted));
    const options = {
      printerName: printer.printerName,
      shellPrinterName: printer.shellPrinterName,
      reissueReasonCode,
    };
    const total = chosen.length;
    const results: (LabelPrintResult & { lotId?: number; isRemainingSheet?: boolean })[] = [];
    const steps = [
      () => splitPrint.run(sources.split, options),
      () => bundlePrint.run(sources.bundle, options),
      () => directPrint.run(sources.direct, options),
    ];

    try {
      for (const step of steps) {
        setProgressBase({ done: results.length, total });
        results.push(...(await step()));
        if (
          results.some(({ outcome }) => outcome === 'printFailed' || outcome === 'issueForbidden')
        )
          break;
      }
    } finally {
      setProgressBase(null);
      setSelected(NO_KEYS);
      for (const queryKey of [splitLotKeys.all, bundleKeys.all, directLotKeys.all])
        void queryClient.invalidateQueries({ queryKey });
    }

    while (results.length < total) results.push({ outcome: 'notSent', message: null });

    const view = toResultView(
      results,
      isPrinted ? issueText.result.reprinted : t.printed,
      issueText.pc.partial,
    );
    const printedCount = results.filter(({ outcome }) => outcome === 'printed').length;
    const isForbidden = results.some(({ outcome }) => outcome === 'issueForbidden');
    const remaining = isPrinted
      ? []
      : results.filter(
          (each) =>
            each.outcome === 'printed' &&
            chosen.some(
              (label) =>
                isRemaining(label) && label.kind === 'split' && label.lot.lotId === each.lotId,
            ),
        );
    const beside = remaining.filter((each) => each.isRemainingSheet === true).length;
    const replaced = remaining.length - beside;
    const text = [
      isForbidden && printedCount > 0 ? t.stoppedAfter(printedCount) : '',
      view.text,
      replaced > 0 ? issueText.result.remainingHint(replaced) : '',
      beside > 0 ? issueText.result.remainingBesideHint(beside) : '',
    ].join('');

    if (view.tone === 'ok' && !isPrinted) setPrintedNote(text);
    else {
      setPrintedNote(null);
      puToast(text, view.tone);
    }
  };

  return {
    workerNo,
    plantId,
    printer,
    isBusy,
    progress:
      progressBase === null
        ? null
        : { done: progressBase.done + (runProgress?.done ?? 0), total: progressBase.total },
    kinds,
    kind,
    changeKind,
    countOf,
    state,
    isPrinted,
    changeState,
    order,
    changeOrder: setOrder,
    dates,
    changeDates,
    isWarehouseTerminal: terminalWarehouseId !== null,
    plantWarehouses,
    chosenWarehouseId,
    changeWarehouse: (id: number | null): void => {
      setChosenWarehouseId(id);
      clearPicks();
    },
    batchNo,
    clearBatch: (): void => {
      setBatchNo(null);
      clearPicks();
    },
    query,
    changeQuery: (value: string): void => {
      setQuery(value);
      setSearchError(null);
    },
    submitSearch,
    searchError,
    rows,
    isLoading: plantId !== null && shownKinds.some((each) => current[each].isLoading),
    failedKinds,
    isAllFailed: shownKinds.length > 0 && failedKinds.length === shownKinds.length,
    refetch,
    isElsewhere:
      query.trim() !== '' &&
      elsewhere.some(
        (label) => (kind === 'all' || label.kind === kind) && matchesLabel(label, query),
      ),
    selected,
    chosen,
    cursor,
    moveCursor: setCursor,
    toggle,
    selectAll: (isOn: boolean): void => {
      setSelected(isOn ? new Set(rows.map((label) => label.key)) : NO_KEYS);
    },
    isAllOn,
    canPrint,
    reasonCount,
    reasons,
    startPrint,
    printedNote,
    reset: (): void => {
      setState('UNPRINTED');
      setKind(initialKind);
      setOrder(defaultOrderOf(initialKind));
      setUnprintedDates(null);
      setPrintedDates(recentWeek());
      setChosenWarehouseId(null);
      setBatchNo(null);
      setQuery('');
      clearPicks();
    },
  };
};
