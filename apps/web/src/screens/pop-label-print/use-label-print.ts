import type { PrintLabelKindCode, PrintLabelQuery } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { hashKey, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { useAccessiblePopScreens } from '../../patterns/pop-access';
import { usePopIdentity } from '../../patterns/pop-identity';
import { LABEL_HUB_PATHS } from '../../patterns/pop-label-hub';
import { usePaused, usePcPage } from '../../patterns/pop-pc';
import { puToast } from '../../patterns/pop-uniform';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { useBundleLabelPrint } from '../goods-issue-qr/bundle-print';
import { useCartLabelPrint } from '../goods-issue-qr/cart-print';
import { toResultView } from '../goods-issue-qr/label-parts';
import type { LabelPrintResult } from '../goods-issue-qr/label-print-run';
import type { LabelState } from '../goods-issue-qr/split-lots';
import { useSplitLabelPrint } from '../goods-issue-qr/split-print';
import { hasBatch } from '../pop-direct-lot-label/direct-lots';
import { useDirectLabelPrint } from '../pop-direct-lot-label/direct-print';
import { useLabelPrinter } from '../pop-material-lot-label/label-printer';
import { useReissueReasons } from '../pop-material-lot-label/queries';
import { useWarehouses } from '../pop-stock-inquiry/queries';
import { isInPeriod, recentWeek, type UnitPeriod } from '../pop-work-history/period';
import { printLabelKeys, useFetchLabels, useLabelPage, useSplitLabels } from './label-list';
import {
  holdsLabel,
  isGroupRow,
  isRemaining,
  LABEL_KINDS,
  labelKeysOf,
  labelTimeOf,
  printSourcesOf,
  sortLabels,
  splitKey,
  type LabelKind,
  type LabelOrder,
  type PrintLabel,
} from './labels';
import { usePrintGate } from './print-gate';

const t = messages.popLabelPrint;
const issueText = messages.goodsIssueQr;

export type LabelKindChoice = 'all' | LabelKind;

type Picks = ReadonlyMap<string, PrintLabel>;

const NO_PICKS: Picks = new Map();
const SEARCH_PAUSE_MS = 250;
const KIND_CODES = {
  split: 'SPLIT',
  bundle: 'BUNDLE',
  direct: 'DIRECT',
  cart: 'CART',
} as const satisfies Record<LabelKind, PrintLabelKindCode>;
const SORT_CODES = { newest: 'NEWEST', oldest: 'OLDEST', place: 'PLACE' } as const satisfies Record<
  LabelOrder,
  PrintLabelQuery['sort']
>;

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
  const kindChoices: LabelKindChoice[] =
    kinds.length === LABEL_KINDS.length ? ['all', ...kinds] : kinds;

  const [state, setState] = useState<LabelState>('UNPRINTED');
  const [chosenKind, setKind] = useState<LabelKindChoice>(initialKind);
  const [order, setOrder] = useState<LabelOrder>(defaultOrderOf(initialKind));
  const [unprintedDates, setUnprintedDates] = useState<UnitPeriod | null>(null);
  const [printedDates, setPrintedDates] = useState<UnitPeriod>(recentWeek);
  const [chosenWarehouseId, setChosenWarehouseId] = useState<number | null>(null);
  const [batchNo, setBatchNo] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [picks, setPicks] = useState(NO_PICKS);
  const [lookupCount, setLookupCount] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [printedNote, setPrintedNote] = useState<string | null>(null);
  const [hasPrintedPacks, setHasPrintedPacks] = useState(false);
  const pickRound = useRef(0);

  const isPrinted = state === 'PRINTED';
  const dates = isPrinted ? printedDates : unprintedDates;
  const warehouses = useWarehouses();
  const warehouseId = terminalWarehouseId ?? chosenWarehouseId;
  const plantWarehouses = (warehouses.data ?? []).filter((each) => each.plantId === plantId);
  const kind = kindChoices.includes(chosenKind) ? chosenKind : (kindChoices[0] ?? 'all');
  const widestKind = kindChoices.includes('all') ? 'all' : kind;
  const warehouse = warehouseId === null ? {} : { warehouseId };
  const q = usePaused(query.trim(), SEARCH_PAUSE_MS);

  const queryOf = (
    ofKind: LabelKindChoice,
    ofDates: UnitPeriod | null,
    text: string,
  ): PrintLabelQuery => ({
    ...warehouse,
    labelState: state,
    ...(ofKind === 'all' ? {} : { kind: KIND_CODES[ofKind] }),
    ...(ofDates === null ? {} : { dateFrom: ofDates.from, dateTo: ofDates.to }),
    ...(batchNo === null ? {} : { batchNo }),
    ...(text === '' ? {} : { q: text }),
    ...(text === '' || isPrinted
      ? {}
      : { otherDateFrom: printedDates.from, otherDateTo: printedDates.to }),
  });
  const listQuery =
    plantId === null || kinds.length === 0
      ? null
      : { ...queryOf(kind, dates, q), sort: SORT_CODES[order], groupSplits: true };
  const page = usePcPage(listQuery, () => {
    setCursor(null);
  });
  const list = useLabelPage(listQuery, page);
  const fetchLabels = useFetchLabels();
  const fetchSplits = useSplitLabels();
  const rows = list.labels;
  const countOf = (each: LabelKindChoice): number | null => {
    const counts = list.data?.kindCounts;

    if (counts === undefined) return null;

    const cart = counts.cart ?? 0;

    if (each === 'all') return counts.split + cart + counts.bundle + counts.direct;

    return each === 'cart' ? cart : counts[each];
  };

  const chosen = [...picks.values()].map(
    (pick) => rows.find((label) => label.key === pick.key) ?? pick,
  );
  const reasonCount = chosen.filter((label) => label.needsReason).length;
  const reasons = useReissueReasons(reasonCount > 0);
  const printer = useLabelPrinter();
  const splitPrint = useSplitLabelPrint(workerNo);
  const bundlePrint = useBundleLabelPrint(workerNo);
  const cartPrint = useCartLabelPrint(workerNo);
  const directPrint = useDirectLabelPrint(workerNo);
  const [progressBase, setProgressBase] = useState<{ done: number; total: number } | null>(null);
  const runProgress =
    splitPrint.progress ?? cartPrint.progress ?? bundlePrint.progress ?? directPrint.progress;
  const gate = usePrintGate();
  const isBusy = progressBase !== null;
  useHoldWarehouse('running', isBusy);
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy && lookupCount === 0;
  const isPicked = (row: PrintLabel): boolean => labelKeysOf(row).every((key) => picks.has(key));
  const isAllOn = rows.length > 0 && rows.every(isPicked);

  const clearPicks = (): void => {
    pickRound.current += 1;
    setPicks(NO_PICKS);
    setCursor(null);
    setSearchError(null);
    setPrintedNote(null);
  };

  const pick = (labels: readonly PrintLabel[]): void => {
    setPicks(
      (previous) => new Map([...previous, ...labels.map((each) => [each.key, each] as const)]),
    );
  };

  const unpick = (labels: readonly PrintLabel[]): void => {
    setPicks((previous) => {
      const next = new Map(previous);

      for (const key of labels.flatMap(labelKeysOf)) next.delete(key);

      return next;
    });
  };

  const lookUp = async (
    work: (isStale: () => boolean) => Promise<void>,
    onFailed: () => void,
  ): Promise<void> => {
    const round = pickRound.current;
    const isStale = (): boolean => pickRound.current !== round;

    setLookupCount((count) => count + 1);
    try {
      await work(isStale);
    } catch {
      if (!isStale()) onFailed();
    } finally {
      setLookupCount((count) => count - 1);
    }
  };

  const pickTogether = async (label: PrintLabel, isStale: () => boolean): Promise<void> => {
    if (isPrinted || label.kind !== 'split') {
      pick([label]);
      return;
    }

    pick([label]);

    const others = label.siblingLotIds.filter((lotId) => splitKey(lotId) !== label.key);
    const siblings = await fetchSplits(others, label.state, warehouse);

    if (!isStale()) pick(siblings);
  };

  const pickRows = (targets: readonly PrintLabel[]): void => {
    const lotIds = targets.filter(isGroupRow).flatMap((row) => row.siblingLotIds);

    pick(targets.filter((row) => !isGroupRow(row)));
    if (lotIds.length === 0) return;

    void lookUp(
      async (isStale) => {
        const labels = await fetchSplits(lotIds, state, warehouse);

        if (!isStale()) pick(labels);
      },
      () => {
        puToast(t.lookupFailed, 'bad');
      },
    );
  };

  const changeState = (next: LabelState, keepsQuery = false): void => {
    setState(next);
    clearPicks();
    if (!keepsQuery) setQuery('');
    else if (next === 'UNPRINTED') setUnprintedDates(null);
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
    const label = rows.find((each) => each.key === key);

    setCursor(key);
    if (isBusy || label === undefined) return;
    if (isPicked(label)) unpick([label]);
    else pickRows([label]);
  };

  const showFound = (found: PrintLabel): void => {
    const at = labelTimeOf(found, isPrinted);
    const day = toPlantDateTimeParts(at)?.date;

    if (kind !== 'all' && kind !== found.kind) setKind(widestKind === 'all' ? 'all' : found.kind);
    if (!isInPeriod(at, dates)) {
      if (!isPrinted) setUnprintedDates(null);
      else if (day !== undefined) setPrintedDates({ unit: 'custom', from: day, to: day });
    }
    if (found.kind === 'direct' && !rows.some((each) => each.key === found.key)) setBatchNo(null);
    setCursor(found.key);
  };

  const clearQuery = (code: string): void => {
    setQuery((current) => (current.trim() === code ? '' : current));
  };

  const findCode = async (code: string, isStale: () => boolean): Promise<void> => {
    if (plantId === null) return;

    const { labels } = await fetchLabels({ ...warehouse, code });
    const hits = labels.filter((each) => kinds.includes(each.kind));
    const found = hits.find((each) => each.state === state);

    if (isStale()) return;
    if (found !== undefined) {
      showFound(found);
      if (q === '' && rows.some((each) => holdsLabel(each, found.key))) clearQuery(code);
      await pickTogether(found, isStale);
      return;
    }

    const countIn = async (ofKind: LabelKindChoice, ofDates: UnitPeriod | null) => {
      const data = await fetchLabels({ ...queryOf(ofKind, ofDates, code), page: 1, size: 1 });

      return { here: data.page.total, elsewhere: data.otherStateTotal ?? 0 };
    };
    const shown = await countIn(kind, dates);

    if (isStale() || shown.here > 0) return;

    const isNarrowed = kind !== widestKind || (!isPrinted && dates !== null);
    const widest = isNarrowed ? await countIn(widestKind, isPrinted ? dates : null) : shown;

    if (isStale()) return;
    if (widest.here > 0 || (shown.elsewhere === 0 && widest.elsewhere > 0)) {
      setKind(widestKind);
      if (!isPrinted) setUnprintedDates(null);
      return;
    }
    if (shown.elsewhere > 0) return;

    const printed = hits.find((each) => each.state === 'PRINTED');
    const issuedOn = toPlantDateTimeParts(printed?.issue?.lastIssuedAt ?? '')?.date;

    if (printed !== undefined && issuedOn !== undefined) {
      changeState('PRINTED', true);
      setKind(widestKind === 'all' ? 'all' : printed.kind);
      setBatchNo(null);
      setPrintedDates({ unit: 'custom', from: issuedOn, to: issuedOn });
      return;
    }

    const isBatch = canDirect && (await hasBatch(client, plantId, code, warehouseId));

    if (isStale()) return;
    if (isBatch) {
      changeKind('direct');
      setBatchNo(code);
    } else setSearchError(t.notFound(code));
    clearQuery(code);
  };

  const submitSearch = (): void => {
    const code = query.trim();

    if (isBusy) return;
    if (code === q) void list.refetch();
    if (code === '') return;
    setSearchError(null);
    void lookUp(
      (isStale) => findCode(code, isStale),
      () => {
        setSearchError(t.lookupFailed);
      },
    );
  };

  const startPrint = async (reissueReasonCode: string | null): Promise<void> => {
    if (!canPrint) return;

    const sources = printSourcesOf(sortLabels(chosen, order, isPrinted));
    const options = {
      printerName: printer.printerName,
      shellPrinterName: printer.shellPrinterName,
      reissueReasonCode,
      canGoOn: gate.canGoOn,
    };

    gate.open();
    const total = chosen.length;
    const results: (LabelPrintResult & { lotId?: number; isRemainingSheet?: boolean })[] = [];
    const steps = [
      () => splitPrint.run(sources.split, options),
      () => cartPrint.run(sources.cart, options),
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
      setPicks(NO_PICKS);
      if (!isPrinted && isAllOn && list.data?.page.total === rows.length) setQuery('');
      void queryClient.invalidateQueries({ queryKey: printLabelKeys.all });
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

    if (view.tone === 'ok' && !isPrinted) {
      setPrintedNote(text);
      setHasPrintedPacks(
        chosen.some(
          (label) => label.kind === 'split' && !isRemaining(label) && label.lot.goodsIssue === null,
        ),
      );
    } else {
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
    kindChoices,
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
    page,
    total: list.data?.page.total,
    gridKey: hashKey([listQuery, page.page]),
    isLoading: list.isLoading || (plantId !== null && access.state === 'loading'),
    isFailed: list.isError,
    refetch: (): void => {
      void list.refetch();
    },
    isSearching: q !== '',
    isElsewhere: (list.data?.otherStateTotal ?? 0) > 0,
    picks,
    chosen,
    cursor,
    moveCursor: setCursor,
    toggle,
    togglePage: (): void => {
      if (isAllOn) unpick(rows);
      else pickRows(rows);
    },
    clearPicked: (): void => {
      pickRound.current += 1;
      setPicks(NO_PICKS);
    },
    isAllOn,
    isPicked,
    canPrint,
    reasonCount,
    reasons,
    startPrint,
    isPaused: gate.isPaused,
    isCancelled: gate.isCancelled,
    pausePrint: gate.pause,
    resumePrint: gate.open,
    cancelPrint: gate.cancel,
    printedNote,
    hasPrintedPacks,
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
