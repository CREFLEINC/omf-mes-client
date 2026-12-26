import { isForbidden } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useLocationNames } from '../pop-location-label/use-location-names';
import { useLabelPaper } from '../../patterns/label/label-paper';
import { PRODUCTION_DEFAULT_PAPER } from '../../patterns/label/production-sheet';
import { parseQtyInput } from '../../patterns/package-qty';
import { usePopIdentity } from '../../patterns/pop-identity';
import { rowsBefore, usePcPage } from '../../patterns/pop-pc';
import { toApiError } from '../../patterns/request';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { useLabelPrinter } from '../pop-material-lot-label/label-printer';
import { useLabelPrintRunner } from '../production-result/flow-print';
import {
  blockViewOf,
  conflictCodeOf,
  conflictDetailOf,
  initialLocationId,
  isRangeRejection,
  isSplitBlockCode,
  qtyProblemOf,
  type BlockView,
} from './model';
import {
  FIRST_QUEUE_PAGE,
  productLotSplitKeys,
  useCreateSplit,
  useReissueSplitLabels,
  useSplitLookup,
  useSplitQueue,
  type ProductLotSplit,
  type SplitLookup,
  type SplitResult,
} from './queries';
import { printOutcomeViewOf, splitPrintTargets, type SplitLabelSource } from './split-print';
import { isInPeriod, type UnitPeriod } from '../pop-work-history/period';

const t = messages.productLotSplit;

export interface SplitDone {
  result: SplitResult;
  source: SplitLabelSource;
  oldQty: number;
}

interface PrintRun {
  total: number;
  isReprint: boolean;
}

export const useLotSplit = ({ isPaged = false }: { isPaged?: boolean } = {}) => {
  const { workerNo, plantId = null, warehouseId = null } = usePopIdentity();
  const nameOfLocation = useLocationNames(warehouseId);
  const queryClient = useQueryClient();

  const printer = useLabelPrinter();
  const { shellPrinterName } = printer;
  const runner = useLabelPrintRunner(workerNo, shellPrinterName);
  const paper = useLabelPaper(shellPrinterName) ?? PRODUCTION_DEFAULT_PAPER;

  const lookup = useSplitLookup();
  const createSplit = useCreateSplit();
  const reissue = useReissueSplitLabels();
  const [dates, setDates] = useState<UnitPeriod | null>(null);
  const queuePage = usePcPage(dates, () => {
    setSelectedSplitId(null);
  });
  const queue = useSplitQueue(
    plantId !== null,
    isPaged ? queuePage : FIRST_QUEUE_PAGE,
    dates !== null,
  );

  const [scanText, setScanText] = useState('');
  const [found, setFound] = useState<SplitLookup | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [locationId, setLocationId] = useState<number | null>(null);
  const [qtyText, setQtyText] = useState('');
  const [rejection, setRejection] = useState<BlockView | null>(null);
  const [isRangeRejected, setRangeRejected] = useState(false);
  const [done, setDone] = useState<SplitDone | null>(null);
  const [printRun, setPrintRun] = useState<PrintRun | null>(null);
  const [notice, setNotice] = useState<{ tone: 'bad' | 'warn'; text: string } | null>(null);
  const [freshSplitId, setFreshSplitId] = useState<number | null>(null);
  const [selectedSplitId, setSelectedSplitId] = useState<number | null>(null);
  const [isReprintOpen, setReprintOpen] = useState(false);

  const foundSplits = queue.data?.items ?? [];
  const inPeriod = foundSplits.filter((each) => isInPeriod(each.splitAt, dates));
  const splits =
    dates === null
      ? foundSplits
      : inPeriod.slice(rowsBefore(queuePage), queuePage.page * queuePage.size);
  const selectedSplit = splits.find((each) => each.productLotSplitId === selectedSplitId) ?? null;
  const isBusy =
    lookup.isPending ||
    createSplit.isPending ||
    reissue.isPending ||
    runner.state.phase === 'sending';

  useHoldWarehouse('running', isBusy);
  useHoldWarehouse('unsaved', found !== null);

  const lot = found?.lot ?? null;
  const lotBlock = found?.blocked ?? null;
  const location = found?.locations.find((each) => each.locationId === locationId) ?? null;
  const uomCode = lot?.uomCode ?? null;
  const qty = parseQtyInput(qtyText);
  const qtyProblem = isRangeRejected ? 'range' : qtyProblemOf(qtyText, location, uomCode);
  const canSplit =
    lot !== null &&
    lotBlock === null &&
    rejection === null &&
    location !== null &&
    qty !== null &&
    qtyProblem === null &&
    workerNo !== null &&
    !isBusy;

  const outcome =
    printRun === null ? null : printOutcomeViewOf(runner.state, printRun.total, printRun.isReprint);

  const clearWork = (): void => {
    setFound(null);
    setLocationId(null);
    setQtyText('');
    setRejection(null);
    setRangeRejected(false);
  };

  const submitScan = (value: string): void => {
    const lotNo = value.trim();
    if (lotNo === '' || isBusy) return;

    setScanText('');
    clearWork();
    setScanError(null);
    setNotice(null);
    setPrintRun(null);
    runner.reset();
    setSelectedSplitId(null);
    createSplit.resetKey();
    lookup.mutate(lotNo, {
      onSuccess: (data) => {
        setFound(data);
        setLocationId(data.blocked === null ? initialLocationId(data.locations) : null);
      },
      onError: (cause) => {
        const error = toApiError(cause);
        setScanError(
          error.kind !== 'network' && error.status === 404
            ? t.work.notFound(lotNo)
            : t.work.lookupFailed,
        );
      },
    });
  };

  const changeQty = (next: string): void => {
    setQtyText(next);
    setRangeRejected(false);
  };

  const startSplit = (): void => {
    if (!canSplit || lot === null || location === null || qty === null || workerNo === null) return;

    const source: SplitLabelSource = {
      itemCode: lot.itemCode,
      itemName: lot.itemName ?? null,
      uomCode: lot.uomCode,
    };
    const oldQty = lot.labelQty;

    createSplit.mutate(
      { lotId: lot.lotId, locationId: location.locationId, qty, workerNo },
      {
        onSuccess: (result) => {
          createSplit.resetKey();
          clearWork();
          setScanText('');
          setFreshSplitId(result.productLotSplitId);
          setDone({ result, source, oldQty });
        },
        onError: (cause) => {
          const error = toApiError(cause);
          const code = conflictCodeOf(error);

          if (error.kind === 'network') {
            setNotice({ tone: 'bad', text: t.result.splitFailed });
            return;
          }
          createSplit.resetKey();
          if (isForbidden(error)) setNotice({ tone: 'bad', text: t.result.forbidden });
          else if (isRangeRejection(error)) setRangeRejected(true);
          else if (isSplitBlockCode(code)) setRejection(blockViewOf(code, conflictDetailOf(error)));
          else setNotice({ tone: 'bad', text: t.result.splitFailed });
        },
      },
    );
  };

  const printLabels = async (
    labels: Parameters<typeof splitPrintTargets>[0],
    source: SplitLabelSource,
    isReprint: boolean,
  ): Promise<void> => {
    setPrintRun({ total: labels.length, isReprint });
    await runner.run(splitPrintTargets(labels, source));
    await queryClient.invalidateQueries({ queryKey: productLotSplitKeys.queue });
  };

  const printDone = (): void => {
    if (done === null) return;
    const { result, source } = done;
    setDone(null);
    void printLabels(
      [
        { role: 'parent', ...result.parentLot },
        { role: 'child', ...result.childLot },
      ],
      source,
      false,
    );
  };

  const startReprint = (split: ProductLotSplit, reasonCode: string) => {
    if (workerNo === null) return;

    reissue.mutate(
      { split, reasonCode, printerName: printer.printerName, workerNo },
      {
        onSuccess: ({ parent, child }) => {
          setReprintOpen(false);
          setSelectedSplitId(null);
          void printLabels(
            [
              {
                role: 'parent',
                documentIssueLogId: parent.documentIssueLogId,
                issueSeq: parent.issueSeq,
                lotNo: split.parentLot.lotNo,
                qty: split.parentLot.qty,
              },
              {
                role: 'child',
                documentIssueLogId: child.documentIssueLogId,
                issueSeq: child.issueSeq,
                lotNo: split.childLot.lotNo,
                qty: split.childLot.qty,
              },
            ],
            {
              itemCode: split.item.itemCode,
              itemName: split.item.itemName ?? null,
              uomCode: split.item.uomCode,
            },
            true,
          );
        },
        onError: (cause) => {
          setReprintOpen(false);
          setNotice({
            tone: 'bad',
            text: isForbidden(toApiError(cause)) ? t.result.forbidden : t.result.reprintFailed,
          });
        },
      },
    );
  };

  const isBlocked = lotBlock !== null || rejection !== null;
  const canEnterQty = lot !== null && lotBlock === null && location !== null;
  const workLead =
    lot === null
      ? t.bar.lead.scan
      : isBlocked
        ? t.bar.lead.blocked
        : location === null
          ? t.bar.lead.location
          : qty === null
            ? t.bar.lead.qty
            : qtyProblem === null
              ? t.bar.lead.ready
              : t.bar.lead.badQty;
  const leadText =
    workerNo === null
      ? t.bar.lead.worker
      : selectedSplit === null
        ? workLead
        : t.bar.lead.reprint(selectedSplit.item.itemName ?? selectedSplit.item.itemCode);

  return {
    workerNo,
    printer,
    paper,
    isBusy,
    scanText,
    changeScan: (value: string): void => {
      setScanText(value);
      setScanError(null);
    },
    submitScan,
    reset: (): void => {
      if (isBusy) return;
      clearWork();
      setScanText('');
      setScanError(null);
      setNotice(null);
      setPrintRun(null);
      runner.reset();
      setSelectedSplitId(null);
      createSplit.resetKey();
    },
    scanError,
    isLooking: lookup.isPending,
    found,
    lot,
    lotBlock,
    rejection,
    notice,
    outcome,
    retryReport: (): void => {
      void runner.retryReport();
    },
    location,
    locationId,
    nameOfLocation,
    chooseLocation: (next: number): void => {
      setLocationId(next);
      setRejection(null);
      setRangeRejected(false);
    },
    uomCode,
    qtyText,
    changeQty,
    qty,
    qtyProblem,
    canEnterQty,
    canSplit,
    isSplitting: createSplit.isPending,
    startSplit,
    leadText,
    workLead: workerNo === null ? t.bar.lead.worker : workLead,
    queue,
    queuePage,
    queueTotal:
      queue.data === undefined || dates === null ? queue.data?.page.total : inPeriod.length,
    dates,
    changeDates: (next: UnitPeriod | null): void => {
      setDates(next);
      setSelectedSplitId(null);
    },
    splits,
    freshSplitId,
    selectedSplitId,
    selectedSplit,
    selectSplit: setSelectedSplitId,
    done,
    closeDone: (): void => {
      setDone(null);
      setPrintRun(null);
      setNotice({ tone: 'warn', text: t.result.notPrinted });
    },
    printDone,
    reprint: {
      isOpen: isReprintOpen,
      isSaving: reissue.isPending,
      open: (): void => {
        setReprintOpen(true);
      },
      cancel: (): void => {
        setReprintOpen(false);
      },
      start: startReprint,
    },
  };
};
