import { messages } from '@omf-mes/i18n';
import { useCallback, useMemo, useRef, useState } from 'react';

import { locationMarkerLabel } from '../../patterns/location-label';
import { usePopIdentity } from '../../patterns/pop-identity';
import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { puToast } from '../../patterns/pop-uniform';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { toPrinterView } from '../pop-material-lot-label/types';
import { usePopLocationLabelEntry } from './entry-context';
import { useLocationLabelWrite, usePrintFlow, type PrintReport } from './mutations';
import { useIssueCounts, usePrinters, useReissueReasons, useWarehouses } from './queries';
import {
  DOCUMENT_TYPE_CODE,
  MAX_TARGETS,
  TARGET_TYPE_CODE,
  type DocumentIssue,
  type Location,
  type LocationUsage,
} from './types';

const t = messages.popLocationLabel;

type LastRunMark = 'printed' | 'failed';
type SeenLocation = Pick<
  Location,
  'locationId' | 'warehouseId' | 'locationCode' | 'locationName' | 'aliasName'
>;

const announce = (reports: readonly PrintReport[]): void => {
  if (reports.length === 0 || reports.every((each) => each.attempt.kind === 'noBridge')) return;

  const printed = reports.filter((each) => each.attempt.kind === 'printed').length;
  const failed = reports.filter((each) => each.attempt.kind === 'failed').length;

  if (failed === 0) puToast(t.print.printed(printed));
  else puToast(t.print.summary(printed, failed), 'warn');
};

type Guard = 'ready' | 'noWorker' | 'noSelection' | 'tooMany' | 'summaryLoading' | 'summaryFailed';

export const useLocationLabel = () => {
  const entry = usePopLocationLabelEntry();

  const { warehouseId: terminalWarehouseId = null } = usePopIdentity();
  const [chosenWarehouseId, setChosenWarehouseId] = useState<number | null>(null);
  const [usage, setUsage] = useState<LocationUsage>('active');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [chosenPrinter, setChosenPrinter] = useState<string | null>(null);
  const [reasonCode, setReasonCode] = useState('');
  const [reissueAsked, setReissueAsked] = useState(false);
  const [reports, setReports] = useState<PrintReport[] | null>(null);
  const [lastRun, setLastRun] = useState<ReadonlyMap<number, LastRunMark>>(new Map());

  const warehouses = useWarehouses();
  const warehouseId =
    chosenWarehouseId ??
    warehouses.data?.find((each) => each.warehouseId === terminalWarehouseId)?.warehouseId ??
    null;
  const printers = usePrinters();
  const summary = useIssueCounts(selectedIds);

  const selectedSet = new Set(selectedIds);
  const reissueCount = [...summary.countOf.values()].filter((count) => count > 0).length;

  const printerViews = useMemo(() => printers.data?.map(toPrinterView), [printers.data]);
  const printerName =
    chosenPrinter ??
    printers.data?.find((each) => each.printerName === terminalPrinterName())?.printerName ??
    printers.data?.find((each) => each.isDefault)?.printerName ??
    null;

  const reasons = useReissueReasons(reissueAsked);

  const seenLocations = useRef(new Map<number, SeenLocation>());
  const see = useCallback((locations: readonly SeenLocation[]): void => {
    for (const each of locations) seenLocations.current.set(each.locationId, each);
  }, []);

  const printFlow = usePrintFlow(entry.workerNo, (record) => {
    const location = seenLocations.current.get(record.target.targetId);
    const warehouse = warehouses.data?.find((each) => each.warehouseId === location?.warehouseId);

    if (location === undefined || warehouse === undefined) return null;

    return {
      warehouseCode: warehouse.warehouseCode,
      locationCode: location.locationCode,
      aliasName: location.aliasName ?? null,
      issueSeq: record.issueSeq,
    };
  });

  const write = useLocationLabelWrite({
    workerNo: entry.workerNo ?? '',
    onSuccess: (issued: DocumentIssue[]) => {
      setReissueAsked(false);
      setReasonCode('');
      void printFlow
        .mutateAsync(issued)
        .then((result) => {
          setReports(result.reports);
          markLastRun(result.reports);
          announce(result.reports);
        })
        .catch((cause: unknown) => {
          const failed = issued.map((record) => ({
            documentIssueLogId: record.documentIssueLogId,
            targetId: record.target.targetId,
            attempt: {
              kind: 'failed' as const,
              reason: cause instanceof Error ? cause.message : String(cause),
            },
            reported: false,
          }));

          setReports(failed);
          markLastRun(failed);
          announce(failed);
        });
    },
  });

  function markLastRun(runReports: readonly PrintReport[]): void {
    const marks = new Map<number, LastRunMark>();

    for (const each of runReports) {
      if (each.attempt.kind === 'printed') marks.set(each.targetId, 'printed');
      else if (each.attempt.kind === 'failed') marks.set(each.targetId, 'failed');
    }

    setLastRun(marks);
    setSelectedIds((current) => current.filter((id) => marks.get(id) !== 'printed'));
  }

  const issue = (reissueReasonCode: string | null): void => {
    write.write({
      documentTypeCode: DOCUMENT_TYPE_CODE,
      targets: selectedIds.map((targetId) => ({ targetTypeCode: TARGET_TYPE_CODE, targetId })),
      ...(reissueReasonCode === null ? {} : { reissueReasonCode }),
      ...(printerName === null ? {} : { printerName }),
    });
  };

  const guard = ((): Guard => {
    if (entry.workerNo === null) return 'noWorker';
    if (selectedIds.length === 0) return 'noSelection';
    if (selectedIds.length > MAX_TARGETS) return 'tooMany';
    if (summary.isError) return 'summaryFailed';
    if (summary.isPending) return 'summaryLoading';

    return 'ready';
  })();

  const onIssueClick = (): void => {
    setReports(null);

    if (reissueCount > 0) {
      setReissueAsked(true);
      setReasonCode('');

      return;
    }

    issue(null);
  };

  const resetList = (): void => {
    setSelectedIds([]);
    setReports(null);
    setLastRun(new Map());
  };

  const setPicked = (ids: readonly number[], on: boolean): void => {
    const target = new Set(ids);

    setSelectedIds((current) =>
      on
        ? [...new Set([...current, ...ids])]
        : current.filter((locationId) => !target.has(locationId)),
    );
    setReports(null);
  };

  const toggle = (locationId: number): void => {
    setSelectedIds((current) =>
      current.includes(locationId)
        ? current.filter((id) => id !== locationId)
        : [...current, locationId],
    );
    setReports(null);
  };

  const isBusy = write.isSaving || printFlow.isPending;
  useHoldWarehouse('running', isBusy);

  return {
    workerNo: entry.workerNo,
    isBusy,
    warehouses,
    warehouseId,
    changeWarehouse: (next: number | null): void => {
      setChosenWarehouseId(next);
      setSearch('');
      resetList();
    },
    usage,
    changeUsage: (next: LocationUsage): void => {
      setUsage(next);
      resetList();
    },
    search,
    setSearch,
    see,
    selectedIds,
    selectedSet,
    setPicked,
    clearPicked: (): void => {
      setSelectedIds([]);
      setReports(null);
    },
    pickAmong: (shown: readonly number[], picked: readonly number[]): void => {
      const target = new Set(shown);

      setSelectedIds((current) => [...current.filter((id) => !target.has(id)), ...picked]);
      setReports(null);
    },
    toggle,
    lastRun,
    printer: {
      query: printers,
      views: printerViews,
      name: printerName,
      select: setChosenPrinter,
    },
    guard,
    retrySummary: summary.refetch,
    requestIssue: (): void => {
      if (guard === 'ready' && !isBusy) onIssueClick();
    },
    isPrinting: printFlow.isPending,
    failures: (reports ?? []).filter((each) => each.attempt.kind === 'failed'),
    unreportedCount: (reports ?? []).filter(
      (each) => each.attempt.kind !== 'noBridge' && !each.reported,
    ).length,
    locationNameOf: (targetId: number): string => {
      const location = seenLocations.current.get(targetId);

      return location === undefined ? String(targetId) : locationMarkerLabel(location);
    },
    reissue: {
      isOpen: reissueAsked,
      count: reissueCount,
      reasons,
      reasonCode,
      setReasonCode,
      isSaving: write.isSaving,
      confirm: (): void => {
        issue(reasonCode);
      },
      close: (): void => {
        setReissueAsked(false);
      },
    },
  };
};

export type LocationLabel = ReturnType<typeof useLocationLabel>;
