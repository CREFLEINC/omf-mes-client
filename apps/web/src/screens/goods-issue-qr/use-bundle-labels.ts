import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { puToast } from '../../patterns/pop-uniform';
import { useLabelPrinter } from '../pop-material-lot-label/label-printer';
import { useReissueReasons } from '../pop-material-lot-label/queries';
import { isInPeriod, type UnitPeriod } from '../pop-work-history/period';
import { useBundleLabelPrint } from './bundle-print';
import {
  compareBundles,
  groupBundles,
  isExactBundleCode,
  matchesBundle,
  needsBundleReason,
  useGoodsIssueBundles,
  type GoodsIssueBundle,
} from './bundles';
import { toResultView } from './label-parts';
import type { LabelState, PrintedPeriod } from './split-lots';
import type { LabelOrder } from './use-split-labels';

const t = messages.goodsIssueQr;
const b = t.bundle;

export const useBundleLabels = (partialText = t.result.partial) => {
  const { workerNo, plantId = null } = usePopIdentity();
  const printing = useBundleLabelPrint(workerNo);
  const isBusy = printing.isRunning;

  const [tab, setTab] = useState<LabelState>('UNPRINTED');
  const [period, setPeriod] = useState<PrintedPeriod>('week');
  const [dates, setDates] = useState<UnitPeriod | null>(null);
  const [order, setOrder] = useState<LabelOrder>('newest');
  const [query, setQuery] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [printedNote, setPrintedNote] = useState<string | null>(null);
  const [revealKey, setRevealKey] = useState<string | null>(null);

  const isPrintedTab = tab === 'PRINTED';
  const unprinted = useGoodsIssueBundles(plantId, 'UNPRINTED', period);
  const printed = useGoodsIssueBundles(
    isPrintedTab || query.trim() !== '' ? plantId : null,
    'PRINTED',
    tab === 'PRINTED' ? (dates ?? period) : period,
  );
  const current = isPrintedTab ? printed : unprinted;
  const other = isPrintedTab ? unprinted : printed;

  const printer = useLabelPrinter();

  const sorted = useMemo(
    () =>
      [...(current.data?.items ?? [])].sort((left, right) =>
        order === 'oldest'
          ? compareBundles(left, right)
          : right.issuedAt.localeCompare(left.issuedAt) || compareBundles(left, right),
      ),
    [current.data, order],
  );
  const rows = useMemo(
    () =>
      sorted.filter(
        (bundle) =>
          matchesBundle(bundle, query) && (tab === 'PRINTED' || isInPeriod(bundle.issuedAt, dates)),
      ),
    [sorted, query, tab, dates],
  );
  const groups = useMemo(() => groupBundles(rows), [rows]);
  const chosen = sorted.filter((bundle) => selected.has(bundle.labelLineId)).sort(compareBundles);
  const reasonCount = chosen.filter(needsBundleReason).length;
  const reasons = useReissueReasons(reasonCount > 0);
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const isAllOn = rows.length > 0 && rows.every((bundle) => selected.has(bundle.labelLineId));
  const elsewhere =
    query.trim() === ''
      ? undefined
      : other.data?.items.find((bundle) => matchesBundle(bundle, query));

  const chooseTab = (next: LabelState, keepQuery = false): void => {
    setTab(next);
    setDates(null);
    setOrder('newest');
    setPrintedNote(null);
    setSelected(new Set());
    setScanError(null);
    if (!keepQuery) setQuery('');
  };

  const setPicked = (bundles: readonly GoodsIssueBundle[], on: boolean): void => {
    setSelected((previous) => {
      const next = new Set(previous);

      for (const { labelLineId } of bundles) {
        if (on) next.add(labelLineId);
        else next.delete(labelLineId);
      }

      return next;
    });
  };

  const submitScan = (value: string): void => {
    const code = value.trim();
    const found = sorted.filter((bundle) => matchesBundle(bundle, code));

    if (
      tab === 'UNPRINTED' &&
      found.length > 0 &&
      !found.some((bundle) => isInPeriod(bundle.issuedAt, dates))
    )
      setDates(null);
    const exact = sorted.filter((bundle) => isExactBundleCode(bundle, code));

    if (exact.length === 1 && exact[0] !== undefined) {
      setPicked(exact, true);
      setQuery('');
      setRevealKey(String(exact[0].goodsIssueId));
      return;
    }

    const isNowhere =
      other.data !== undefined &&
      ![...sorted, ...other.data.items].some((bundle) => matchesBundle(bundle, code));

    if (isNowhere) {
      setQuery('');
      setScanError(b.notFound(code));
    }
  };

  const startPrint = async (reasonCode: string | null): Promise<void> => {
    const results = await printing.run(chosen, {
      printerName: printer.printerName,
      shellPrinterName: printer.shellPrinterName,
      reissueReasonCode: reasonCode,
    });

    setSelected(new Set());
    const view = toResultView(results, isPrintedTab ? t.result.reprinted : b.printed, partialText);

    if (view.tone === 'ok' && !isPrintedTab) setPrintedNote(view.text);
    else {
      setPrintedNote(null);
      puToast(view.text, view.tone);
    }
  };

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
    changeOrder: setOrder,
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
    unprintedCount: unprinted.data?.unprintedCount ?? null,
    rows,
    groups,
    selected,
    chosen,
    setPicked,
    clearPicked: (): void => {
      setSelected(new Set());
    },
    isAllOn,
    canPrint,
    reasonCount,
    reasons,
    startPrint,
    printedNote,
    revealKey,
    elsewhere: elsewhere ?? null,
  };
};
