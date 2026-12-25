import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuFlow,
  PuKeypad,
  PuNote,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuStack,
  PuCount,
  applyKeypadKey,
  puToast,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { SaveErrorBanner } from '../../patterns/master';
import { formatQty } from '../../patterns/package-qty';
import { toApiError } from '../../patterns/request';
import { useWorkerSession } from '../../patterns/worker-session';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { CODE_GROUPS, labelOfCode, toCodeOptions } from '../oqc-inspection/code-options';
import { FIXED_AXES } from '../oqc-inspection/filters';
import { QueueLoadErrorBanner } from '../oqc-inspection/load-error-banner';
import {
  EMPTY_QUANTITY_DRAFT,
  canConfirm,
  hasQuantityError,
  toSendableNumber,
  type QuantityDraft,
} from '../oqc-inspection/quantity-draft';
import {
  useCodeValues,
  useInspectionQueue,
  useInspectionRequestDetail,
  useInspectionRounds,
  useSaveInspectionResult,
} from '../oqc-inspection/queries';
import { serialBlockedReason, toSerialInputs, type SerialRow } from '../oqc-inspection/serials';
import { formatDateTime, latestRound, orderedRounds } from '../oqc-inspection/types';
import { useUomLookup, withUom } from '../oqc-inspection/uom-lookup';
import { targetSignatureOf, type WriteTargetSignature } from '../oqc-inspection/write-target';
import {
  PopConfirmDialog,
  PopJudgmentStep,
  PopQuantityStep,
  judgmentTone,
  usePopJudgment,
} from './judgment';
import { blockedTextOf, lotNoOfRequest } from './lot-model';
import { PopLotCancelBlocked, PopLotCancelButton, PopLotCancelDialog } from './lot-cancel';
import {
  PopLotOqcBar,
  PopLotOqcConfirm,
  PopLotOqcDetail,
  PopLotScan,
  usePopLotOqc,
} from './lot-oqc';
import { useLotOqcLookup } from './lot-queries';
import { PopOqcPad } from './pad';
import { useDoneQueue } from './queries';
import { isUnjudgeable, PopQueueList } from './queue-list';
import { PopRequestBand } from './request-summary';
import { PopSerialDialog, PopSerialSummary } from './serial-step';
import { PopShipmentBar, PopShipmentDetail, usePopShipmentForm } from './shipment';
import { isJudgedOpen, isShipmentOqc } from '../oqc-inspection/shipment-oqc';
import './uniform.css';

const PENDING_SIZE = 200;

const t = messages.popOqcInspection;

type Step = 'quantity' | 'judgment';

export const PopOqcInspectionScreen = () => {
  const formId = useId();
  const identity = usePopIdentity();
  const workerSession = useWorkerSession();
  const workerNo = identity.workerNo?.trim() || workerSession?.worker.workerNo?.trim() || null;

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [folded, setFolded] = useState(false);
  const lot = usePopLotOqc({
    workerNo,
    onScan: () => {
      setSelectedId(null);
    },
    onOpenRequest: setSelectedId,
  });

  const [view, setView] = useState<'pending' | 'done'>('pending');
  const pendingQueue = useInspectionQueue({
    inspectionTypeCode: FIXED_AXES.inspectionTypeCode,
    pendingOnly: true,
    page: 1,
    size: PENDING_SIZE,
  });
  const doneQueue = useDoneQueue(FIXED_AXES.inspectionTypeCode);
  const queue = view === 'pending' ? pendingQueue : doneQueue;
  const pendingRows = pendingQueue.data?.rows ?? [];
  const unsortedWaiting = pendingRows.filter((row) => !isJudgedOpen(row));
  const waitingRows = [
    ...unsortedWaiting.filter((row) => !isUnjudgeable(row)),
    ...unsortedWaiting.filter(isUnjudgeable),
  ];
  const judgedRows = pendingRows.filter(isJudgedOpen);
  const viewCount = {
    pending: waitingRows.length,
    done: judgedRows.length + (doneQueue.data?.total ?? 0),
  };
  const detail = useInspectionRequestDetail(selectedId);
  const isNewFlow = detail.data !== undefined && isShipmentOqc(detail.data);
  const shipmentForm = usePopShipmentForm(isNewFlow ? selectedId : null, workerNo);
  const uoms = useUomLookup();
  const uomCode = uoms.codeOf(detail.data?.uomId);
  const rounds = useInspectionRounds(selectedId);
  const round = latestRound(rounds.data ?? []);

  const [isReinspecting, setIsReinspecting] = useState(false);
  const previousResultId = isReinspecting ? (round?.inspectionResultId ?? null) : null;
  const isReinspectingNow = previousResultId !== null;

  const [isJustSaved, setIsJustSaved] = useState(false);
  const [draft, setDraft] = useState<QuantityDraft>(EMPTY_QUANTITY_DRAFT);
  const [step, setStep] = useState<Step>('quantity');
  const [keypadTarget, setKeypadTarget] = useState<keyof QuantityDraft>('accepted');
  const [serialOpen, setSerialOpen] = useState(false);

  const judgmentValues = useCodeValues(CODE_GROUPS.overallJudgment);
  const judgmentOptions = toCodeOptions(judgmentValues.data ?? []);
  const [judgment, setJudgment] = useState('');
  const autoJudgmentRef = useRef(false);
  const [serialRows, setSerialRows] = useState<SerialRow[]>([]);

  const writeTargetRef = useRef<WriteTargetSignature | null>(null);
  const writeTarget = selectedId === null ? null : targetSignatureOf(selectedId, previousResultId);
  const savedToastRef = useRef<string | null>(null);

  const save = useSaveInspectionResult(
    selectedId,
    () => {
      if (writeTargetRef.current === null || writeTargetRef.current !== writeTarget) return;

      writeTargetRef.current = null;
      setIsJustSaved(true);
      setSerialRows([]);
    },
    workerNo ?? undefined,
  );

  const roundId = round?.inspectionResultId ?? null;
  const { acceptedQty, rejectedQty, heldQty } = round ?? {
    acceptedQty: 0,
    rejectedQty: 0,
    heldQty: 0,
  };
  const storedJudgment = round?.overallJudgmentCode ?? '';

  const draftOf = (
    source: { acceptedQty: number; rejectedQty: number; heldQty: number } | null,
  ): QuantityDraft =>
    source === null
      ? EMPTY_QUANTITY_DRAFT
      : {
          accepted: String(source.acceptedQty),
          rejected: String(source.rejectedQty),
          held: String(source.heldQty),
        };

  /* R1·R2 — 값으로 되돌리고, 의존성에 `selectedId` 가 반드시 든다(회차 없는 의뢰끼리 옮길 때). */
  useEffect(() => {
    setIsReinspecting(false);
    autoJudgmentRef.current = false;
    setJudgment(storedJudgment);
    setDraft(draftOf(roundId === null ? null : { acceptedQty, rejectedQty, heldQty }));
    setStep('quantity');
    setKeypadTarget('accepted');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, roundId, acceptedQty, rejectedQty, heldQty, storedJudgment]);

  useEffect(() => {
    writeTargetRef.current = null;
    setIsJustSaved(false);
    setSerialRows([]);
    setSerialOpen(false);
  }, [selectedId]);

  useEffect(() => {
    if (!isJustSaved || savedToastRef.current === null) return;
    puToast(savedToastRef.current);
    savedToastRef.current = null;
  }, [isJustSaved]);

  useEffect(() => {
    if (!autoJudgmentRef.current) return;
    if (draft.accepted.trim() !== '' && Number(draft.accepted) === inspectedQty) return;
    autoJudgmentRef.current = false;
    setJudgment('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.accepted]);

  const storedDraft = draftOf(roundId === null ? null : { acceptedQty, rejectedQty, heldQty });
  useHoldWarehouse(
    'unsaved',
    !isJustSaved &&
      (serialRows.length > 0 ||
        judgment !== storedJudgment ||
        JSON.stringify(draft) !== JSON.stringify(storedDraft)),
  );

  const rows = view === 'pending' ? waitingRows : [...judgedRows, ...(doneQueue.data?.rows ?? [])];

  const inspectedQty = isReinspectingNow
    ? (detail.data?.targetQty ?? 0)
    : (round?.inspectedQty ?? detail.data?.targetQty ?? 0);

  const saveResult = (inspectionRequestId: number, uomId: number, inspectedAt: string): void => {
    if (writeTarget === null || workerNo === null) return;

    setIsJustSaved(false);
    writeTargetRef.current = writeTarget;
    savedToastRef.current = t.bar.saved(
      detail.data?.inspectionRequestNo ?? '',
      labelOfCode(judgmentOptions, judgment),
    );
    save.write({
      inspectionRequestId,
      inspectedQty,
      acceptedQty: toSendableNumber(draft.accepted),
      rejectedQty: toSendableNumber(draft.rejected),
      heldQty: toSendableNumber(draft.held),
      uomId,
      overallJudgmentCode: judgment,
      inspectedAt,
      previousResultId,
      serials: toSerialInputs(serialRows),
    });
  };

  const formReady =
    selectedId !== null && detail.data !== undefined && !rounds.isError && !rounds.isPending;
  const formRound = isReinspectingNow ? null : round;

  const judgmentState = usePopJudgment({
    active: formReady,
    idleReason: selectedId === null ? t.bar.blocked.noSelection : t.bar.blocked.loading,
    resetKey: selectedId,
    round: formRound,
    inspectedQty,
    draft,
    judgmentOptions,
    judgment,
    isSaving: save.isSaving,
    isJustSaved,
    workerNo,
    serialBlockedReason: serialBlockedReason(serialRows, inspectedQty, draft.rejected),
  });

  const startReinspection = (): void => {
    const requestLotNo = lotNoOfRequest(detail.data);
    if (requestLotNo !== null) {
      lot.find(requestLotNo);
      return;
    }
    setIsJustSaved(false);
    setDraft(EMPTY_QUANTITY_DRAFT);
    setJudgment('');
    setSerialRows([]);
    setStep('quantity');
    setKeypadTarget('accepted');
    setIsReinspecting(true);
  };

  const cancelReinspection = (): void => {
    setIsReinspecting(false);
    setDraft(draftOf(round));
    setJudgment(storedJudgment);
    setSerialRows([]);
    setStep('quantity');
  };

  const showResult = selectedId === null ? view === 'done' : formReady && judgmentState.isLocked;
  const judgedLotNo = showResult && selectedId !== null ? lotNoOfRequest(detail.data) : null;
  const judgedLot = useLotOqcLookup(judgedLotNo);
  const lastJudgment = judgedLotNo === null ? null : (judgedLot.data?.lastJudgment ?? null);
  const cancelBlockedCode =
    lastJudgment === null || judgedLot.isFetching
      ? null
      : lastJudgment.inspectionResultId !== roundId
        ? 'NOT_LAST_JUDGMENT'
        : lastJudgment.cancelBlockedCode;
  const lotBlockedCode = detail.data?.lotOqcBlockedCode;
  const lotBlocked = lotBlockedCode === undefined ? null : blockedTextOf(lotBlockedCode);
  const editable = formReady && !judgmentState.isLocked;
  const inQuantity = !showResult && step === 'quantity';
  const showKeypad = inQuantity && !isNewFlow && selectedId !== null;
  const nextReason: string | null = !formReady
    ? selectedId === null
      ? t.bar.blocked.noSelection
      : t.bar.blocked.loading
    : !canConfirm(judgmentState.totals) || hasQuantityError(judgmentState.errors)
      ? t.bar.blocked.totals
      : null;
  const allAccepted =
    draft.accepted.trim() !== '' && Number(draft.accepted) === inspectedQty && inspectedQty > 0;
  const goJudgment = (): void => {
    if (nextReason !== null) return;
    if (judgment === '' && allAccepted && judgmentOptions.some((o) => o.value === 'ACCEPTED')) {
      setJudgment('ACCEPTED');
      autoJudgmentRef.current = true;
    }
    setStep('judgment');
  };
  const keypadOn = editable && inQuantity && !save.isSaving;
  const isShipment = detail.data?.targetTypeCode === 'SHIPMENT_REQUEST';
  const ngSerials = serialRows.filter((row) => row.judgment === 'NG').length;

  const results = orderedRounds(rounds.data ?? []).reverse();

  const title = showResult
    ? t.result.resultTitle
    : inQuantity
      ? t.result.quantityTitle
      : t.result.judgmentTitle;

  const roundChip =
    selectedId === null || !formReady ? undefined : isReinspectingNow ? (
      <PuChip tone="info">{t.result.reinspectRound((rounds.data?.length ?? 0) + 1)}</PuChip>
    ) : (
      <PuChip>{t.result.round(round?.inspectionRound ?? 1)}</PuChip>
    );

  const showFlow =
    selectedId !== null &&
    detail.data !== undefined &&
    !detail.isError &&
    !rounds.isError &&
    !rounds.isPending &&
    !showResult;
  const flow = (
    <PuFlow
      label={t.result.flowLabel}
      current={inQuantity ? 0 : 1}
      steps={[
        {
          label: t.result.quantityTitle,
          done: !inQuantity,
          onGo: () => {
            setStep('quantity');
          },
        },
        {
          label: t.result.judgmentTitle,
          disabled: nextReason !== null,
          onGo: goJudgment,
        },
      ]}
    />
  );

  const workBody = (() => {
    if (selectedId === null) {
      return <PuEmpty icon="file" title={t.detail.nothingSelectedTitle} />;
    }
    if (detail.isError) {
      return (
        <QueueLoadErrorBanner
          error={toApiError(detail.error)}
          onRetry={() => void detail.refetch()}
        />
      );
    }
    if (detail.data === undefined) return <PuNote>{t.detail.loading}</PuNote>;

    const band = (
      <PopRequestBand
        detail={detail.data}
        itemName={rows.find((row) => row.inspectionRequestId === selectedId)?.itemName}
        history={isReinspectingNow ? (rounds.data ?? []) : undefined}
        judgmentOptions={judgmentOptions}
        uom={uomCode}
      />
    );

    if (rounds.isError) {
      return (
        <>
          {band}
          <QueueLoadErrorBanner
            error={toApiError(rounds.error)}
            onRetry={() => void rounds.refetch()}
          />
        </>
      );
    }
    if (rounds.isPending) {
      return (
        <>
          {band}
          <PuNote>{t.result.loading}</PuNote>
        </>
      );
    }

    if (showResult) {
      return (
        <>
          {band}
          {!judgmentState.isConfirmed && <PuNote tone="warn">{t.result.draftElsewhere}</PuNote>}
          {lotBlocked !== null && (
            <PuNote>
              <b>{lotBlocked.title}</b> {lotBlocked.detail}
            </PuNote>
          )}
          {cancelBlockedCode !== null && <PopLotCancelBlocked code={cancelBlockedCode} />}
          <PuScrollList className="table" label={t.result.resultTitle}>
            <table className="pu-table lg oqc-rounds" aria-label={t.result.resultTitle}>
              <colgroup>
                <col className="oqc-col-round" />
                <col className="oqc-col-state" />
                <col />
                <col />
                <col />
                <col />
                <col className="oqc-col-at" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{t.result.columns.round}</th>
                  <th scope="col">{t.result.columns.judgment}</th>
                  <th scope="col">{t.result.summary.inspectedQty}</th>
                  <th scope="col">{t.result.summary.accepted}</th>
                  <th scope="col">{t.result.summary.rejected}</th>
                  <th scope="col">{t.result.summary.held}</th>
                  <th scope="col">{t.result.columns.confirmedAt}</th>
                </tr>
              </thead>
              <tbody>
                {results.map((item) => (
                  <tr key={item.inspectionResultId} data-scroll-row={item.inspectionResultId}>
                    <td className="mid">{t.result.round(item.inspectionRound)}</td>
                    <td className="mid">
                      <PuChip tone={judgmentTone(item.overallJudgmentCode)}>
                        {labelOfCode(judgmentOptions, item.overallJudgmentCode)}
                      </PuChip>
                    </td>
                    {[item.inspectedQty, item.acceptedQty, item.rejectedQty, item.heldQty].map(
                      (qty, index) => (
                        <td key={index} className="num">
                          {withUom(formatQty(qty), uomCode)}
                        </td>
                      ),
                    )}
                    <td className="mid">
                      {item.confirmedAt === null ? '-' : formatDateTime(item.confirmedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PuScrollList>
        </>
      );
    }

    return (
      <>
        {band}
        {inQuantity ? (
          <PopQuantityStep
            formId={formId}
            draft={draft}
            onChange={setDraft}
            disabled={!keypadOn}
            target={keypadOn ? keypadTarget : null}
            onTarget={setKeypadTarget}
            fieldErrors={save.fieldErrors}
            uom={uomCode}
          />
        ) : (
          <PopJudgmentStep
            formId={formId}
            state={judgmentState}
            reinspectRound={isReinspectingNow ? (rounds.data?.length ?? 0) + 1 : null}
            inspectedQty={inspectedQty}
            uom={uomCode}
            judgmentOptions={judgmentOptions}
            judgment={judgment}
            onJudgmentChange={(code) => {
              autoJudgmentRef.current = false;
              setJudgment(code);
            }}
            disabled={!editable || save.isSaving}
            hasLot={detail.data.lotId !== null}
            fieldErrors={save.fieldErrors}
            serials={
              isShipment ? (
                <PopSerialSummary
                  rows={serialRows}
                  disabled={save.isSaving}
                  onOpen={() => {
                    setSerialOpen(true);
                  }}
                />
              ) : undefined
            }
          />
        )}
      </>
    );
  })();

  const listEmpty = queue.isError ? null : queue.isPending ? (
    <PuNote>{t.queue.loading}</PuNote>
  ) : (
    <PuEmpty icon="list" title={view === 'pending' ? t.queue.empty : t.queue.doneEmpty} />
  );

  const actionBar = (
    <PuActionBar>
      {showResult ? (
        selectedId !== null && (
          <>
            {lastJudgment !== null && judgedLot.data && (
              <PopLotCancelButton
                form={lot.cancel}
                target={{
                  inspectionResultId: lastJudgment.inspectionResultId,
                  lotNo: judgedLot.data.lotNo,
                  itemName: judgedLot.data.itemName,
                  judgment: lastJudgment.judgmentCode,
                }}
                disabled={cancelBlockedCode !== null || judgedLot.isFetching || rounds.isFetching}
              />
            )}
            <PuButton disabled={lotBlocked !== null} onClick={startReinspection}>
              {t.bar.reinspect}
            </PuButton>
          </>
        )
      ) : (
        <>
          {!inQuantity && (
            <PuButton
              disabled={save.isSaving}
              onClick={() => {
                setStep('quantity');
              }}
            >
              {t.bar.prev}
            </PuButton>
          )}
          {isReinspectingNow && (
            <PuButton disabled={save.isSaving} onClick={cancelReinspection}>
              {t.bar.reinspectCancel}
            </PuButton>
          )}
          {inQuantity ? (
            <PuButton
              key="next"
              variant="primary"
              disabled={nextReason !== null}
              title={nextReason ?? undefined}
              onClick={goJudgment}
            >
              {t.bar.next}
            </PuButton>
          ) : (
            <PuButton
              key="save"
              type="submit"
              form={formId}
              variant="primary"
              disabled={judgmentState.blockedReason !== null || save.isSaving}
              title={judgmentState.blockedReason ?? undefined}
            >
              {save.isSaving ? t.bar.saving : t.bar.save}
            </PuButton>
          )}
        </>
      )}
    </PuActionBar>
  );

  const lotMode = lot.active && selectedId === null;
  const lotRowId = lotMode
    ? (rows.find((row) => lotNoOfRequest(row) === lot.lotNo)?.inspectionRequestId ?? null)
    : null;
  const formPad = lotMode
    ? lot.open
      ? { target: lot.padTarget, disabled: lot.busy, onEnter: lot.padEnter }
      : null
    : isNewFlow && shipmentForm.padOpen
      ? {
          target: shipmentForm.padTarget,
          disabled: shipmentForm.save.isSaving,
          onEnter: () => {
            shipmentForm.goNextPad(shipmentForm.padKey);
          },
        }
      : null;

  return (
    <PuScreen
      className="oqc-u pu-wh"
      actionBar={
        lotMode ? (
          <PopLotOqcBar form={lot} />
        ) : isNewFlow ? (
          <PopShipmentBar form={shipmentForm} />
        ) : (
          actionBar
        )
      }
    >
      <PuCols variant={showKeypad || formPad !== null ? 'lk' : 'list'}>
        <PuStack className="oqc-left">
          <PopLotScan form={lot} disabled={save.isSaving} />
          <PuSection
            className="oqc-list-card"
            head={
              <PuSeg
                label={t.queue.viewLabel}
                value={view}
                onChange={(key) => {
                  if (view === key || save.isSaving || lot.busy) return;
                  setSelectedId(null);
                  setView(key);
                }}
                options={[
                  {
                    value: 'pending',
                    label: (
                      <>
                        {t.queue.heading} <PuCount>{viewCount.pending}</PuCount>
                      </>
                    ),
                  },
                  {
                    value: 'done',
                    label: (
                      <>
                        {t.queue.doneHeading} <PuCount>{viewCount.done}</PuCount>
                      </>
                    ),
                  },
                ]}
              />
            }
            fold={{ label: t.queue.listName, folded, onChange: setFolded }}
          >
            {queue.isError && (
              <QueueLoadErrorBanner
                error={toApiError(queue.error)}
                onRetry={() =>
                  void (view === 'done' && doneQueue.isFetchNextPageError
                    ? doneQueue.fetchNextPage()
                    : queue.refetch())
                }
              />
            )}
            {rows.length === 0 ? (
              listEmpty
            ) : (
              <PopQueueList
                key={view}
                rows={rows}
                total={viewCount[view]}
                selectedId={selectedId ?? lotRowId}
                onNearEnd={() => {
                  if (view !== 'done') return;
                  if (doneQueue.hasNextPage && !doneQueue.isFetching && !doneQueue.isError)
                    void doneQueue.fetchNextPage();
                }}
                uomOf={uoms.codeOf}
                onSelect={(id) => {
                  if (save.isSaving || lot.busy) return;
                  const rowLotNo = lotNoOfRequest(
                    rows.find((row) => row.inspectionRequestId === id),
                  );
                  if (view === 'pending' && rowLotNo !== null && id !== lotRowId) {
                    lot.find(rowLotNo);
                    return;
                  }
                  lot.close();
                  if (id === lotRowId) return;
                  setSelectedId((current) => (current === id ? null : id));
                }}
              />
            )}
          </PuSection>
        </PuStack>

        {lotMode ? (
          <PuSection label={messages.popLotOqc.title} className="oqc-work">
            <PopWorkerMissingBanner workerNo={workerNo} />
            <PopLotOqcDetail form={lot} />
          </PuSection>
        ) : isNewFlow ? (
          <PuSection label={t.detail.bandLabel} className="oqc-work">
            <PopWorkerMissingBanner workerNo={workerNo} />
            <PopShipmentDetail form={shipmentForm} uomCode={uomCode} />
          </PuSection>
        ) : (
          <PuSection
            title={showResult ? title : undefined}
            label={title}
            head={showFlow ? flow : undefined}
            meta={roundChip}
            className="oqc-work"
          >
            <PopWorkerMissingBanner workerNo={workerNo} />
            {save.error !== null && judgmentState.openedAt === null && (
              <SaveErrorBanner error={save.error} onReload={() => void rounds.refetch()} />
            )}
            {workBody}
          </PuSection>
        )}

        {formPad !== null && (
          <PopOqcPad
            target={formPad.target}
            disabled={formPad.disabled}
            onEnter={formPad.onEnter}
          />
        )}

        {showKeypad && (
          <PuSection title={t.result.keypadTitle}>
            <PuKeypad
              targetLabel={keypadOn ? t.result.fields[keypadTarget] : null}
              disabled={!keypadOn}
              onKey={(key) => {
                setDraft((prev) => ({
                  ...prev,
                  [keypadTarget]: applyKeypadKey(prev[keypadTarget], key, { maxDecimals: 6 }),
                }));
              }}
              onClearAll={() => {
                setDraft((prev) => ({ ...prev, [keypadTarget]: '' }));
              }}
            />
          </PuSection>
        )}
      </PuCols>

      {lotMode && <PopLotOqcConfirm form={lot} />}
      <PopLotCancelDialog form={lot.cancel} />

      {!isNewFlow && serialOpen && selectedId !== null && detail.data !== undefined && (
        <PopSerialDialog
          inspectionRequestId={selectedId}
          itemId={detail.data.itemId}
          rows={serialRows}
          onChange={setSerialRows}
          serverError={save.fieldErrors.serials}
          disabled={save.isSaving}
          onClose={() => {
            setSerialOpen(false);
          }}
        />
      )}

      {!isNewFlow &&
        judgmentState.openedAt !== null &&
        selectedId !== null &&
        detail.data !== undefined && (
          <PopConfirmDialog
            inspectionRequestNo={detail.data.inspectionRequestNo}
            judgmentOptions={judgmentOptions}
            judgment={judgment}
            inspectedQty={inspectedQty}
            uom={uomCode}
            preview={judgmentState.preview}
            hasLot={detail.data.lotId !== null}
            serialSummary={isShipment ? t.serial.count(serialRows.length, ngSerials) : undefined}
            saveError={save.error}
            onReload={() => void rounds.refetch()}
            isSaving={save.isSaving}
            onClose={judgmentState.closeDialog}
            onConfirm={() => {
              const openedAt = judgmentState.openedAt;
              if (openedAt === null || detail.data === undefined) return;
              saveResult(selectedId, detail.data.uomId, openedAt);
            }}
          />
        )}
    </PuScreen>
  );
};
