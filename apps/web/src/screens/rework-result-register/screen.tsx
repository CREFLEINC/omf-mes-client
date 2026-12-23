import type { ApiError, components } from '@omf-mes/api-client';
import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';

import { PopItemName } from '../../patterns/pop-lot-no';
import { PopSelect as Select } from '../../patterns/pop-select';

import { useApiClient } from '../../patterns/api-context';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  popGateDeniedText,
  popGateProcessId,
  popGateUnidentifiedText,
  usePopProcessGate,
} from '../../patterns/pop-process-gate';
import {
  PuActionBar,
  PuBand,
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuField,
  PuFlow,
  PuHelpButton,
  PuIcon,
  PuInput,
  PuKeypad,
  PuNote,
  PuScreen,
  PuScrollList,
  PuSection,
  PuUnit,
  applyKeypadKey,
  puToast,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import {
  drainReworkResults,
  enqueueReworkResult,
  pendingReworkResultCount,
  type AcceptedSplit,
  type DrainResult,
} from './outbox';
import {
  reworkResultKeys,
  useDispositionDecisions,
  useReworkDefectCodes,
  useReworkProductionLots,
  useReworkSource,
  useReworkSourceLot,
  useReworkWorkOrders,
} from './queries';
import {
  EMPTY_QUANTITIES,
  quantityTotal,
  quantityVerdict,
  readQuantity,
  reworkDispositionProgress,
  decidedOnText,
  toProductionResult,
  toTypedQuantity,
  type QuantityDrafts,
  type QuantityKey,
} from './result';
import { useUomLookup } from './uom-lookup';
import { PopTopPrinter, PopTopStatus } from '../../patterns/pop-top-status';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import {
  choosePrinter,
  rememberPrinterName,
  storedPrinterName,
} from '../pop-material-lot-label/printer-choice';
import {
  usePrinters,
  useReissueReasons,
  useShellSelectsPrinter,
} from '../pop-material-lot-label/queries';
import { useLabelPrintRunner } from '../production-result/flow-print';
import { ReprintReasonDialog } from '../pop-work-history/reprint-dialog';
import {
  issueFailureNoteOf,
  printNoteOf,
  useIssueSourceLotLabel,
  type SourceLabelNote,
} from './source-label';
import { ListOrderButton, listDateTimeText, type ListOrder } from '../../patterns/pop-list-order';
import './uniform.css';

type WorkOrder = components['schemas']['WorkOrder'];

const quantityKeys: QuantityKey[] = ['goodQty', 'defectQty', 'holdQty', 'scrapQty'];

type Step = 'input' | 'defect';

const STEP_KEYS: Record<Step, QuantityKey[]> = {
  input: ['goodQty', 'holdQty', 'scrapQty'],
  defect: ['defectQty'],
};

const refreshAfterDrain = (queryClient: QueryClient, result: DrainResult): void => {
  if (result.accepted === 0) return;
  void queryClient.invalidateQueries({ queryKey: reworkResultKeys.list });
  void queryClient.invalidateQueries({
    queryKey: reworkResultKeys.dispositionsAll,
    refetchType: 'none',
  });
};

export const ReworkResultRegisterScreen = () => {
  const t = messages.reworkResultRegister;
  const titleId = useId();
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const identity = usePopIdentity();
  const [folded, setFolded] = useState(false);
  const [listOrder, setListOrder] = useState<ListOrder>('newest');
  const { open: releasedOrders, planned: plannedOrders } = useReworkWorkOrders(listOrder);
  const plannedAll = plannedOrders.data?.items ?? [];
  const plannedRows = releasedOrders.isSuccess && !releasedOrders.hasNextPage ? plannedAll : [];
  const plannedIds = new Set(plannedRows.map((row) => row.workOrderId));
  const rows = [...(releasedOrders.data?.items ?? []), ...plannedRows];
  const listTotal = (releasedOrders.data?.total ?? 0) + plannedAll.length;
  const defectCodeId = useId();
  const goodLotFieldId = useId();
  const [searchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const id = Number(searchParams.get('workOrderId'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [step, setStep] = useState<Step>('input');
  const [activeKey, setActiveKey] = useState<QuantityKey>('goodQty');
  const [drafts, setDrafts] = useState<QuantityDrafts>(EMPTY_QUANTITIES);
  const [defectCode, setDefectCode] = useState<string | null>(null);
  const [goodLotId, setGoodLotId] = useState<string | null>(null);
  const defectCodes = useReworkDefectCodes();
  const [queued, setQueued] = useState(false);
  const [queueError, setQueueError] = useState(false);
  const [rejection, setRejection] = useState<ApiError | null>(null);
  const [acceptedSplit, setAcceptedSplit] = useState<AcceptedSplit | null>(null);
  const printers = usePrinters();
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [pickedPrinter, setPickedPrinter] = useState<string | null>(null);
  const [rememberedPrinter] = useState(storedPrinterName);
  const headPrinter = choosePrinter(
    printers.data ?? [],
    pickedPrinter,
    isPrinterSelectable ? rememberedPrinter : null,
  ).printer;
  const shellPrinterName = isPrinterSelectable ? (headPrinter?.printerName ?? null) : null;
  const labelRunner = useLabelPrintRunner(identity.workerNo, shellPrinterName);
  const issueLabel = useIssueSourceLotLabel();
  const [isLabelDialogOpen, setLabelDialogOpen] = useState(false);
  const reissueReasons = useReissueReasons(isLabelDialogOpen);
  const [labelFailure, setLabelFailure] = useState<SourceLabelNote | null>(null);
  const isLabelBusy = issueLabel.isPending || labelRunner.state.phase === 'sending';
  const [pendingCount, setPendingCount] = useState(pendingReworkResultCount);
  const [isOnline, setIsOnline] = useState(() => globalThis.navigator.onLine);

  const foundSelected = rows.find((row) => row.workOrderId === selectedId) ?? null;
  const [heldSelected, setHeldSelected] = useState<WorkOrder | null>(null);
  useEffect(() => {
    if (foundSelected !== null) setHeldSelected(foundSelected);
  }, [foundSelected]);
  const selected =
    foundSelected ?? (heldSelected?.workOrderId === selectedId ? heldSelected : null);
  const nonconformanceId = selected?.reworkSourceNonconformanceId ?? null;
  const source = useReworkSource(nonconformanceId);
  const dispositions = useDispositionDecisions(nonconformanceId);
  const sourceLot = useReworkSourceLot(selected?.reworkSourceLotId ?? null);
  const productionLots = useReworkProductionLots(selected?.workOrderId ?? null);
  const selectedWorkOrder: WorkOrder | null = selected;
  const gate = usePopProcessGate({
    terminalId: identity.terminalId,
    processId: popGateProcessId(selectedWorkOrder?.processId, identity.processes),
    workOrder: { processName: selectedWorkOrder?.processName ?? null },
    flag: 'canInputResult',
  });
  const uom = useUomLookup();
  const progress = reworkDispositionProgress(dispositions.data?.items ?? []);
  const reworkDecision =
    dispositions.data?.items.find((item) => item.dispositionTypeCode === 'REWORK') ?? null;
  const total = quantityTotal(drafts);
  const verdict = quantityVerdict(total, progress.remaining);
  const remaining = Math.max(0, progress.remaining - total);
  const uomLabel = selected === null ? '' : (uom.labelOf(selected.uomId) ?? '');
  const allowsDecimal = selected !== null && uom.decimalScaleOf(selected.uomId) > 0;
  useEffect(() => {
    setDrafts(EMPTY_QUANTITIES);
    setDefectCode(null);
    setGoodLotId(null);
    setQueued(false);
    setQueueError(false);
    setRejection(null);
    setAcceptedSplit(null);
    setLabelFailure(null);
    labelRunner.reset();
    setStep('input');
    setActiveKey('goodQty');
  }, [selectedId]);
  useEffect(() => {
    const drain = () => {
      setIsOnline(true);
      void drainReworkResults(client)
        .then((result) => {
          setPendingCount(pendingReworkResultCount());
          setRejection(result.lastRejection);
          if (result.lastSplit !== null) setAcceptedSplit(result.lastSplit);
          if (result.rejected > 0) setQueued(false);
          refreshAfterDrain(queryClient, result);
        })
        .catch(() => setPendingCount(pendingReworkResultCount()));
    };
    const offline = () => setIsOnline(false);
    if (globalThis.navigator.onLine) drain();
    globalThis.addEventListener('online', drain);
    globalThis.addEventListener('offline', offline);
    return () => {
      globalThis.removeEventListener('online', drain);
      globalThis.removeEventListener('offline', offline);
    };
  }, [client, queryClient]);
  const gateReason = ((): string | null => {
    if (selected === null) return null;
    switch (gate.verdict) {
      case 'unidentified':
        return popGateUnidentifiedText(t.gateUnidentified, null);
      case 'checking':
        return t.gateChecking;
      case 'unavailable':
        return t.gateUnavailable;
      case 'denied':
        return popGateDeniedText(gate, 'canInputResult');
      case 'allowed':
        return null;
    }
  })();
  const defectCodeOptions = defectCodes.data?.items ?? [];
  const defectCodesUnavailable =
    defectCodes.isError || (defectCodes.isSuccess && defectCodeOptions.length === 0);
  const defectCodeRequired = readQuantity(drafts.defectQty) > 0 && !defectCodesUnavailable;
  const defectCodeMissing = defectCodeRequired && defectCode === null;
  const goodLotOptions = productionLots.data ?? [];
  const asksGoodLot = goodLotOptions.length > 1;
  const hasGoodQty = readQuantity(drafts.goodQty) > 0;
  const goodLotMissing = asksGoodLot && hasGoodQty && goodLotId === null;
  const goodLotUnsettled = hasGoodQty && (productionLots.isPending || goodLotMissing);
  const canSave =
    selected !== null &&
    source.isSuccess &&
    dispositions.isSuccess &&
    progress.remaining > 0 &&
    (verdict === 'partial' || verdict === 'complete') &&
    !defectCodeMissing &&
    !goodLotUnsettled &&
    gateReason === null &&
    identity.workerNo !== null &&
    !queued;
  const canConfirm =
    selected !== null &&
    source.isSuccess &&
    dispositions.isSuccess &&
    progress.remaining > 0 &&
    verdict !== 'exceeded' &&
    !goodLotUnsettled &&
    gateReason === null &&
    identity.workerNo !== null &&
    !queued;
  const save = () => {
    if (!canSave || selected === null || identity.workerNo === null) return;
    try {
      enqueueReworkResult(
        identity.workerNo,
        toProductionResult(
          selected,
          drafts,
          new Date(),
          asksGoodLot && goodLotId !== null ? Number(goodLotId) : null,
        ),
      );
    } catch {
      setQueueError(true);
      return;
    }
    setQueueError(false);
    setPendingCount(pendingReworkResultCount());
    setQueued(true);
    puToast(t.queued);
    if (globalThis.navigator.onLine) {
      void drainReworkResults(client)
        .then((result) => {
          setPendingCount(pendingReworkResultCount());
          setRejection(result.lastRejection);
          if (result.lastSplit !== null) setAcceptedSplit(result.lastSplit);
          if (result.rejected > 0) setQueued(false);
          refreshAfterDrain(queryClient, result);
        })
        .catch(() => setPendingCount(pendingReworkResultCount()));
    }
  };
  const hasSomethingToReset =
    selected !== null &&
    (quantityKeys.some((key) => drafts[key] !== '') ||
      goodLotId !== null ||
      queued ||
      queueError ||
      rejection !== null ||
      acceptedSplit !== null);

  const goStep = (next: Step) => {
    setStep(next);
    setActiveKey(STEP_KEYS[next][0] ?? 'goodQty');
  };

  const reset = () => {
    setDrafts(EMPTY_QUANTITIES);
    setDefectCode(null);
    setGoodLotId(null);
    setQueued(false);
    setQueueError(false);
    setRejection(null);
    setAcceptedSplit(null);
    setLabelFailure(null);
    labelRunner.reset();
    goStep('input');
    void queryClient.refetchQueries({
      queryKey: reworkResultKeys.dispositionsAll,
      type: 'active',
      stale: true,
    });
  };

  const setDraft = (key: QuantityKey, value: string) => {
    setDrafts((current) => ({ ...current, [key]: value }));
  };

  const plannedStartOf = (row: WorkOrder) => {
    const at = listDateTimeText(row.plannedStartAt);

    return at === null ? null : (
      <>
        <span>{t.list.plannedStart}</span>
        <b className="w">{at}</b>
      </>
    );
  };

  const listSection = (
    <PuSection
      title={t.workOrders}
      fold={{ label: t.workOrders, folded, onChange: setFolded }}
      bodyClassName="rwu-list-body"
      meta={
        listTotal > 1 ? (
          <ListOrderButton
            value={listOrder}
            onChange={(next) => {
              setSelectedId(null);
              setListOrder(next);
            }}
          />
        ) : undefined
      }
    >
      {(releasedOrders.isError || plannedOrders.isError) && (
        <PuNote tone="bad">
          <b>{t.loadError}</b>{' '}
          <span>{serverReasonOf(toApiError(releasedOrders.error ?? plannedOrders.error))}</span>
        </PuNote>
      )}
      {releasedOrders.isSuccess && plannedOrders.isSuccess && listTotal === 0 && (
        <PuEmpty icon="list" title={t.empty} />
      )}
      {rows.length > 0 && (
        <PuScrollList
          key={listOrder}
          label={t.workOrders}
          total={listTotal}
          revealKey={selectedId}
          onNearEnd={() => {
            if (releasedOrders.hasNextPage && !releasedOrders.isFetching)
              void releasedOrders.fetchNextPage();
          }}
        >
          <div className="pu-list">
            {rows.map((row) => {
              const qty = t.qtyWithUom(String(row.orderQty), uom.labelOf(row.uomId) ?? '');

              if (plannedIds.has(row.workOrderId)) {
                return (
                  <div
                    key={`p-${String(row.workOrderId)}`}
                    data-scroll-row={row.workOrderId}
                    className="pu-item rwu-item is-dim"
                  >
                    <div className="pu-item-top">
                      <PopItemName
                        className="name"
                        text={row.itemName ?? row.itemCode ?? `#${String(row.itemId)}`}
                      />
                      <span className="chips">
                        <PuChip>{t.list.plannedChip}</PuChip>
                      </span>
                    </div>
                    <div className="pu-item-sub rwu-sub">
                      <span className="rwu-ids">
                        <span>{row.itemCode ?? `#${String(row.itemId)}`}</span>
                        <span>{row.workOrderNo}</span>
                      </span>
                      <span>{t.list.qty}</span>
                      <b className="w">{qty}</b>
                      {plannedStartOf(row)}
                      <span>{t.list.status}</span>
                      <span className="w">{t.notReleased}</span>
                    </div>
                  </div>
                );
              }

              const isSelected = row.workOrderId === selectedId;
              const current = Math.min(total, progress.remaining);
              const over = verdict === 'exceeded';
              const done = progress.completed + current;
              const pct = Math.min(100, (done / Math.max(progress.target, 1)) * 100);

              return (
                <button
                  key={row.workOrderId}
                  type="button"
                  data-scroll-row={row.workOrderId}
                  className={`pu-item rwu-item${isSelected ? ' is-selected' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() =>
                    setSelectedId((current) =>
                      current === row.workOrderId ? null : row.workOrderId,
                    )
                  }
                >
                  <div className="pu-item-top">
                    <PopItemName
                      className="name"
                      text={row.itemName ?? row.itemCode ?? `#${String(row.itemId)}`}
                    />
                    <span className="chips">
                      <PuChip tone="info">{t.list.reworkChip}</PuChip>
                    </span>
                  </div>
                  <div className="pu-item-sub rwu-sub">
                    <span className="rwu-ids">
                      <span>{row.itemCode ?? `#${String(row.itemId)}`}</span>
                      <span>{row.workOrderNo}</span>
                    </span>
                    {isSelected && reworkDecision !== null ? (
                      <>
                        <span>{t.list.disposition}</span>
                        <b className="w">
                          {t.qtyWithUom(
                            String(reworkDecision.decisionQty),
                            uom.labelOf(reworkDecision.uomId) ?? '',
                          )}
                        </b>
                      </>
                    ) : (
                      <>
                        <span>{t.list.qty}</span>
                        <b className="w">{qty}</b>
                      </>
                    )}
                    {plannedStartOf(row)}
                    {isSelected && sourceLot.data !== undefined && (
                      <>
                        <span>{t.list.sourceLot}</span>
                        <b className="w">{sourceLot.data.lot.lotNo}</b>
                      </>
                    )}
                    {isSelected && source.data !== undefined && (
                      <>
                        <span>{t.list.nonconformance}</span>
                        <b className="w">{source.data.description}</b>
                      </>
                    )}
                    {isSelected && dispositions.isSuccess && (
                      <>
                        <span>{t.list.progress}</span>
                        <span className="w rwu-prog">
                          <b>{t.progressValue(String(done), String(progress.target), uomLabel)}</b>
                          <span className="pu-progress">
                            <i
                              className={over ? 'is-over' : undefined}
                              style={{ width: `${pct}%` }}
                            />
                          </span>
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </PuScrollList>
      )}
    </PuSection>
  );

  const splitShown =
    selected !== null && acceptedSplit?.workOrderId === selected.workOrderId
      ? acceptedSplit.split
      : null;

  const isSourceSplit =
    splitShown !== null && selected !== null && splitShown.lotId !== selected.reworkSourceLotId;
  const sourceLotNo = sourceLot.data?.lot.lotNo ?? null;
  const labelNote = labelFailure ?? printNoteOf(labelRunner.state);

  const reissueSourceLabel = (reasonCode: string) => {
    const sourceLotId = selected?.reworkSourceLotId ?? null;
    if (sourceLotId === null || identity.workerNo === null) return;
    setLabelFailure(null);
    labelRunner.reset();
    issueLabel.mutate(
      {
        lotId: sourceLotId,
        reasonCode,
        printerName: headPrinter?.printerName ?? null,
        workerNo: identity.workerNo,
      },
      {
        onSuccess: (issue) => {
          setLabelDialogOpen(false);
          void labelRunner.run([
            {
              documentIssueLogId: issue.documentIssueLogId,
              label: issue.lotNo ?? sourceLotNo ?? '',
            },
          ]);
        },
        onError: (cause) => {
          setLabelDialogOpen(false);
          setLabelFailure(issueFailureNoteOf(cause));
        },
      },
    );
  };

  const verdictNote =
    selected === null || !dispositions.isSuccess
      ? null
      : verdict === 'exceeded'
        ? { tone: 'bad' as const, text: t.exceeded(progress.remaining, uomLabel) }
        : verdict === 'partial'
          ? { tone: 'warn' as const, text: t.partial(remaining, uomLabel) }
          : null;

  const quantityField = (key: QuantityKey) => {
    const inputId = `${titleId}-${key}`;

    return (
      <PuField key={key} label={t.quantities[key]} htmlFor={inputId}>
        <div className="pu-row">
          <PuInput
            id={inputId}
            numeric
            placeholder="0"
            value={drafts[key]}
            target={activeKey === key}
            inputMode="decimal"
            autoComplete="off"
            onFocus={() => setActiveKey(key)}
            onClick={() => setActiveKey(key)}
            onChange={(event) => setDraft(key, toTypedQuantity(event.target.value, allowsDecimal))}
          />
          {uomLabel !== '' && <PuUnit>{uomLabel}</PuUnit>}
        </div>
      </PuField>
    );
  };

  const centerSection =
    selected === null ? (
      <PuSection title={t.steps.input}>
        <PuEmpty icon="list" title={t.pickTitle} hint={t.pickHint} />
      </PuSection>
    ) : (
      <PuSection
        label={step === 'defect' ? t.steps.defect : t.steps.input}
        head={
          <PuFlow
            label={t.steps.label}
            current={step === 'defect' ? 1 : 0}
            steps={[
              {
                label: t.steps.input,
                done: step === 'defect',
                onGo: step === 'defect' ? () => goStep('input') : undefined,
              },
              { label: t.steps.defect },
            ]}
          />
        }
        meta={
          <>
            <PuChip tone={verdict === 'exceeded' ? 'bad' : verdict === 'complete' ? 'ok' : 'info'}>
              {`${t.total} ${String(total)} / ${String(progress.remaining)}`}
            </PuChip>
            <PuHelpButton title={t.helpTitle} closeLabel={t.helpConfirm}>
              <p className="pu-dialog-text">{t.reworkHint}</p>
              <p className="pu-dialog-text">{t.lotHint}</p>
            </PuHelpButton>
          </>
        }
      >
        <PuBand
          grid={3}
          label={t.workOrders}
          items={[
            {
              wide: true,
              label: (
                <>
                  <PuIcon name="list" />
                  {t.sourceLot}
                </>
              ),
              value:
                sourceLot.data === undefined
                  ? t.unknown
                  : t.sourceLotValue(
                      sourceLot.data.lot.lotNo,
                      String(sourceLot.data.lot.initialQty),
                      uom.labelOf(sourceLot.data.lot.uomId) ?? '',
                    ),
            },
            {
              wide: true,
              label: (
                <>
                  <PuIcon name="check" />
                  {t.disposition}
                </>
              ),
              value:
                reworkDecision === null
                  ? t.unknown
                  : t.dispositionValue(
                      String(reworkDecision.decisionQty),
                      uom.labelOf(reworkDecision.uomId) ?? '',
                      decidedOnText(reworkDecision.decidedAt),
                    ),
            },
            {
              wide: true,
              label: (
                <>
                  <PuIcon name="warn" />
                  {t.nonconformance}
                </>
              ),
              value:
                source.data === undefined
                  ? t.unknown
                  : t.nonconformanceValue(source.data.nonconformanceNo, source.data.description),
            },
          ]}
        />
        {(source.isError || dispositions.isError) && (
          <PuNote tone="bad">
            <b>{t.loadError}</b>{' '}
            <span>{serverReasonOf(toApiError(source.error ?? dispositions.error))}</span>
          </PuNote>
        )}
        {verdictNote !== null && <PuNote tone={verdictNote.tone}>{verdictNote.text}</PuNote>}
        {gateReason !== null && <PuNote tone="warn">{gateReason}</PuNote>}
        {queueError && <PuNote tone="bad">{t.queueError}</PuNote>}
        {splitShown !== null && (
          <PuNote
            tone="warn"
            action={
              isSourceSplit ? (
                <PuButton
                  size="sm"
                  icon="print"
                  disabled={identity.workerNo === null || isLabelBusy}
                  onClick={() => setLabelDialogOpen(true)}
                >
                  {t.sourceLabel.reissue}
                </PuButton>
              ) : undefined
            }
          >
            <b>
              {splitShown.lotId === selected?.reworkSourceLotId
                ? t.split.wholeTitle
                : t.split.title}
            </b>{' '}
            <span>
              {t.split.value(
                splitShown.lotNo,
                String(splitShown.qty),
                uomLabel,
                splitShown.nonconformanceNo,
              )}
            </span>
          </PuNote>
        )}
        {labelNote !== null && (
          <PuNote
            tone={labelNote.tone}
            live
            action={
              labelNote.canRetryReport ? (
                <PuButton size="sm" onClick={() => void labelRunner.retryReport()}>
                  {t.sourceLabel.retryReport}
                </PuButton>
              ) : undefined
            }
          >
            {labelNote.text}
          </PuNote>
        )}
        {rejection !== null && (
          <PuNote tone="bad">
            <b>{t.rejected}</b> <span>{serverReasonOf(rejection) ?? t.rejectedHint}</span>
          </PuNote>
        )}
        <div className={STEP_KEYS[step].length === 3 ? 'pu-grid3' : 'pu-grid2'}>
          {STEP_KEYS[step].map(quantityField)}
          {step === 'defect' && (
            <PuField label={t.defectCode} htmlFor={defectCodeId} required={defectCodeRequired}>
              <Select
                id={defectCodeId}
                options={defectCodeOptions.map((code) => ({
                  value: String(code.defectCodeId),
                  label: `${code.defectCode} ${code.defectName}`,
                }))}
                value={defectCode}
                onChange={setDefectCode}
                invalid={defectCodeMissing}
                placeholder={
                  defectCodes.isSuccess && defectCodeOptions.length === 0
                    ? t.defectCodeEmpty
                    : t.defectCodePlaceholder
                }
                disabled={defectCodeOptions.length === 0}
              />
              {defectCodes.isError && (
                <PuNote
                  tone="warn"
                  action={
                    <PuButton size="sm" onClick={() => void defectCodes.refetch()}>
                      {t.defectCodeRetry}
                    </PuButton>
                  }
                >
                  {t.defectCodeLoadFailed}
                </PuNote>
              )}
            </PuField>
          )}
        </div>
        {step === 'input' && asksGoodLot && (
          <PuField label={t.goodLot.label} htmlFor={goodLotFieldId} required={hasGoodQty}>
            <Select
              id={goodLotFieldId}
              options={goodLotOptions.map((lot) => ({
                value: String(lot.lotId),
                label: t.goodLot.option(
                  lot.lotNo,
                  String(lot.initialQty),
                  uom.labelOf(lot.uomId) ?? '',
                ),
              }))}
              value={goodLotId}
              onChange={setGoodLotId}
              invalid={goodLotMissing}
              placeholder={t.goodLot.placeholder}
            />
          </PuField>
        )}
        {step === 'input' && productionLots.isError && (
          <PuNote
            tone="warn"
            action={
              <PuButton size="sm" onClick={() => void productionLots.refetch()}>
                {t.goodLot.retry}
              </PuButton>
            }
          >
            {t.goodLot.loadFailed}
          </PuNote>
        )}
      </PuSection>
    );

  const keypadSection = (
    <PuSection
      title={t.keypad.title}
      meta={uomLabel === '' ? undefined : t.keypad.unit(uomLabel)}
      disabled={selected === null}
    >
      <PuKeypad
        targetLabel={selected === null ? null : t.quantities[activeKey]}
        decimal={allowsDecimal}
        disabled={selected === null}
        onKey={(key) => {
          setDrafts((current) => ({
            ...current,
            [activeKey]: applyKeypadKey(current[activeKey], key, { decimal: allowsDecimal }),
          }));
        }}
        onClearAll={() => setDraft(activeKey, '')}
      />
    </PuSection>
  );

  return (
    <main className="pop-ui rwu-root" aria-label={t.title}>
      <PopTopStatus>
        {pendingCount > 0 && (
          <Chip variant="status" size="md" status="warning">
            {t.pending(pendingCount)}
          </Chip>
        )}
      </PopTopStatus>
      <PopTopPrinter>
        <PrinterChip
          printers={printers.data}
          selected={headPrinter}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={isLabelBusy}
          onRetry={() => {
            void printers.refetch();
          }}
          onSelect={(name) => {
            setPickedPrinter(name);
            rememberPrinterName(name);
          }}
        />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={identity.workerNo} />

      <PuScreen
        actionBar={
          <PuActionBar>
            {step === 'input' ? (
              <>
                <PuButton icon="reset" disabled={!hasSomethingToReset} onClick={reset}>
                  {t.reset}
                </PuButton>
                <PuButton variant="primary" disabled={!canConfirm} onClick={() => goStep('defect')}>
                  {t.confirm}
                </PuButton>
              </>
            ) : (
              <>
                <PuButton onClick={() => goStep('input')}>{t.prev}</PuButton>
                <PuButton variant="primary" disabled={!canSave} onClick={save}>
                  {t.save}
                </PuButton>
              </>
            )}
          </PuActionBar>
        }
      >
        <PuCols variant="lk">
          {listSection}
          {centerSection}
          {keypadSection}
        </PuCols>
      </PuScreen>
      {isLabelDialogOpen && (
        <ReprintReasonDialog
          reasons={reissueReasons}
          target={sourceLotNo ?? t.unknown}
          printerName={headPrinter?.printerName ?? null}
          onCancel={() => setLabelDialogOpen(false)}
          onConfirm={reissueSourceLabel}
        />
      )}
    </main>
  );
};
