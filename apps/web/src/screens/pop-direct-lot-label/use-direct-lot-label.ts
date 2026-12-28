import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { usePopIdentity } from '../../patterns/pop-identity';
import { useLatestScan } from '../../patterns/pop-latest-scan';
import { scanFailureText } from '../../patterns/pop-scan-timeout';
import { sortByTime, type ListOrder } from '../../patterns/pop-list-order';
import { puToast, type PuToastTone } from '../../patterns/pop-uniform';
import { useLabelPrinter } from '../pop-material-lot-label/label-printer';
import { useReissueReasons } from '../pop-material-lot-label/queries';
import { useWarehouses } from '../pop-stock-inquiry/queries';
import { isInPeriod, type UnitPeriod } from '../pop-work-history/period';
import {
  byLocation,
  findDirectLot,
  findLocation,
  hasBatch,
  matchesDirectLot,
  needsReissueReason,
  useDirectRegistrationLots,
  type DirectLotFilter,
  type FoundLot,
  type LabelState,
} from './direct-lots';
import { useDirectLabelPrint, type DirectPrintResult } from './direct-print';

const t = messages.popDirectLotLabel;

export type DirectOrder = ListOrder | 'location';

type ScanFilter =
  { kind: 'location'; locationId: number; label: string } | { kind: 'batch'; batchNo: string };

const defaultOrderOf = (state: LabelState): DirectOrder =>
  state === 'UNPRINTED' ? 'oldest' : 'newest';

interface ResultView {
  tone: PuToastTone;
  text: string;
}

const toResultView = (results: readonly DirectPrintResult[], isReprint: boolean): ResultView => {
  const count = (outcome: DirectPrintResult['outcome']) =>
    results.filter((each) => each.outcome === outcome).length;
  const printed = count('printed');
  const failed = count('printFailed');
  const notSent = count('notSent');
  const issueFailed = results.filter((each) => each.outcome === 'issueFailed');

  if (count('issueForbidden') > 0) return { tone: 'bad', text: t.result.forbidden };

  const tail = [
    issueFailed.length > 0
      ? t.result.issueFailed(issueFailed.length, issueFailed[0]?.message ?? '')
      : '',
    notSent > 0 ? t.result.notSent(notSent) : '',
  ].join('');

  if (failed > 0) {
    return { tone: 'warn', text: t.result.partial(results.length, printed, failed) + tail };
  }

  if (printed === 0) return { tone: 'bad', text: tail.trim() };

  return {
    tone: tail === '' ? 'ok' : 'warn',
    text: (isReprint ? t.result.reprinted : t.result.printed(printed)) + tail,
  };
};

export const useDirectLotLabel = () => {
  const { client } = useApiClient();
  const { workerNo, plantId = null, warehouseId: terminalWarehouseId = null } = usePopIdentity();
  const printing = useDirectLabelPrint(workerNo);
  const scanning = useLatestScan();

  const [tab, setTab] = useState<LabelState>('UNPRINTED');
  const [order, setOrder] = useState<DirectOrder>('location');
  const [chosenWarehouseId, setChosenWarehouseId] = useState<number | null>(null);
  const [scanFilter, setScanFilter] = useState<ScanFilter | null>(null);
  const [query, setQuery] = useState('');
  const [dates, setDates] = useState<UnitPeriod | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [isReasonOpen, setReasonOpen] = useState(false);
  const [scannedLot, setScannedLot] = useState<FoundLot | null>(null);

  const warehouses = useWarehouses();
  const isWarehouseTerminal = terminalWarehouseId !== null;
  const warehouseId = terminalWarehouseId ?? chosenWarehouseId;
  const plantWarehouses = useMemo(
    () => (warehouses.data ?? []).filter((each) => each.plantId === plantId),
    [warehouses.data, plantId],
  );
  const filter = useMemo(
    (): DirectLotFilter => ({
      warehouseId,
      locationId: scanFilter?.kind === 'location' ? scanFilter.locationId : null,
      batchNo: scanFilter?.kind === 'batch' ? scanFilter.batchNo : null,
    }),
    [warehouseId, scanFilter],
  );

  const unprinted = useDirectRegistrationLots(plantId, 'UNPRINTED', filter);
  const printed = useDirectRegistrationLots(
    tab === 'PRINTED' ? plantId : null,
    'PRINTED',
    filter,
    dates !== null,
  );
  const current = tab === 'UNPRINTED' ? unprinted : printed;

  const printer = useLabelPrinter();

  const unprintedCount = unprinted.data?.unprintedCount ?? null;
  const isPrintedTab = tab === 'PRINTED';

  const all = useMemo(() => {
    const items = current.data?.items ?? [];
    return scannedLot === null ||
      scannedLot.state !== tab ||
      items.some((lot) => lot.lotId === scannedLot.lot.lotId)
      ? items
      : [scannedLot.lot, ...items];
  }, [current.data, scannedLot, tab]);
  const ordered = useMemo(
    () =>
      order === 'location'
        ? [...all].sort(byLocation)
        : sortByTime(all, order, (lot) =>
            isPrintedTab ? (lot.labelIssue?.lastIssuedAt ?? lot.postedAt) : lot.postedAt,
          ),
    [all, order, isPrintedTab],
  );
  const rows = useMemo(
    () => ordered.filter((lot) => matchesDirectLot(lot, query) && isInPeriod(lot.postedAt, dates)),
    [ordered, query, dates],
  );
  const lotById = useMemo(() => new Map(all.map((lot) => [lot.lotId, lot] as const)), [all]);
  const chosen = all.filter((lot) => selected.has(lot.lotId));
  const chosenNeedingReason = chosen.filter(needsReissueReason);
  const asksReason = chosenNeedingReason.length > 0;
  const reasons = useReissueReasons(asksReason);
  const isBusy = printing.isRunning;
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const allOn = rows.length > 0 && rows.every((lot) => selected.has(lot.lotId));

  const [revealId, setRevealId] = useState<number | null>(null);

  const chooseTab = (next: LabelState): void => {
    setTab(next);
    setOrder((previous) => (previous === 'location' ? previous : defaultOrderOf(next)));
    setSelected(new Set());
    setScanError(null);
    setQuery('');
  };

  const toggle = (lotId: number): void => {
    setSelected((previous) => {
      if (isPrintedTab) return previous.has(lotId) ? new Set() : new Set([lotId]);

      const next = new Set(previous);

      if (next.has(lotId)) next.delete(lotId);
      else next.add(lotId);

      return next;
    });
  };

  const selectAll = (on: boolean): void => {
    setSelected(on ? new Set(rows.map((lot) => lot.lotId)) : new Set());
  };

  const submitScan = async (value: string, keepsMatches = false): Promise<void> => {
    const code = value.trim();

    if (code === '' || plantId === null) return;

    const settleQuery = (next: string): void => {
      setQuery((typed) => (typed.trim() === code ? next : typed));
    };
    const inView = all.find((lot) => lot.lotNo === code);
    const applyScanFilter = (next: ScanFilter): void => {
      setScanFilter(next);
      setScannedLot(null);
      setSelected(new Set());
      settleQuery('');
      setScanError(null);
    };

    if (inView !== undefined) {
      scanning.supersede();
      if (!isInPeriod(inView.postedAt, dates)) setDates(null);
      setSelected((previous) =>
        isPrintedTab ? new Set([inView.lotId]) : new Set([...previous, inView.lotId]),
      );
      setQuery('');
      setScanError(null);
      setRevealId(inView.lotId);
      return;
    }

    const result = await scanning.look(async (signal) => {
      const [lot, place] = await Promise.all([
        findDirectLot(client, plantId, code, signal),
        findLocation(client, code, warehouseId, signal),
      ]);

      return {
        found: lot,
        location: place,
        isBatch:
          lot === null &&
          place === null &&
          (await hasBatch(client, plantId, code, warehouseId, signal)),
      };
    });

    if (result.kind === 'stale') return;
    if (result.kind === 'failed') {
      settleQuery('');
      setScanError(scanFailureText(result.cause, t.search.lookupFailed));
      return;
    }

    const { found, location, isBatch } = result.value;

    if (found === null && location !== null) {
      applyScanFilter({ kind: 'location', ...location });
      return;
    }

    if (found === null && isBatch) {
      applyScanFilter({ kind: 'batch', batchNo: code });
      return;
    }

    if (found === null) {
      if (keepsMatches && all.some((lot) => matchesDirectLot(lot, code))) return;
      settleQuery('');
      setScanError(t.search.notDirect);
      return;
    }

    setScanFilter(null);
    setDates(null);
    setTab(found.state);
    setScannedLot(found);
    setOrder((previous) => (previous === 'location' ? previous : defaultOrderOf(found.state)));
    setSelected(new Set([found.lot.lotId]));
    setScanError(null);
    settleQuery(found.lot.lotNo);
  };

  const startPrint = async (reasonCode: string | null): Promise<void> => {
    const results = await printing.run(chosen, {
      printerName: printer.printerName,
      shellPrinterName: printer.shellPrinterName,
      reissueReasonCode: reasonCode,
    });

    setSelected(new Set());
    const view = toResultView(results, isPrintedTab);

    puToast(view.text, view.tone);
  };

  const changeWarehouse = (id: number | null): void => {
    setChosenWarehouseId(id);
    setScanFilter(null);
    setSelected(new Set());
  };

  const changeQuery = (value: string): void => {
    setQuery(value);
    setScanError(null);
  };

  const clearScanFilter = (): void => {
    setScanFilter(null);
    setSelected(new Set());
  };

  const requestPrint = (): void => {
    if (!canPrint) return;
    if (asksReason) setReasonOpen(true);
    else void startPrint(null);
  };

  return {
    plantId,
    workerNo,
    isWarehouseTerminal,
    warehouses,
    plantWarehouses,
    chosenWarehouseId,
    changeWarehouse,
    tab,
    chooseTab,
    isPrintedTab,
    unprintedCount,
    order,
    changeOrder: setOrder,
    dates,
    changeDates: (next: UnitPeriod | null): void => {
      setDates(next);
      setSelected(new Set());
    },
    query,
    changeQuery,
    submitScan,
    isLooking: scanning.isLooking,
    scanError,
    scanFilter,
    clearScanFilter,
    filter,
    current,
    rows,
    revealId,
    selected,
    chosen,
    allOn,
    toggle,
    selectAll,
    printer,
    isBusy,
    canPrint,
    progress: printing.progress,
    requestPrint,
    reasonDialog: {
      isOpen: isReasonOpen,
      reasons,
      needCount: isPrintedTab ? null : chosenNeedingReason.length,
      cancel: () => {
        setReasonOpen(false);
      },
      confirm: (code: string) => {
        setReasonOpen(false);
        void startPrint(code);
      },
    },
  };
};
