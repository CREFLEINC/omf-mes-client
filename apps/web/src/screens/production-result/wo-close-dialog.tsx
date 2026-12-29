import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';

import { localName, masterName } from '../../patterns/master-name';
import { SaveErrorBanner } from '../../patterns/master';
import { PopSelect } from '../../patterns/pop-select';
import {
  applyKeypadKey,
  PuBigQty,
  PuButton,
  PuDialog,
  PuField,
  PuInput,
  PuKeypad,
  PuNote,
  PuTextKeyboard,
  type PuKey,
} from '../../patterns/pop-uniform';
import { addedQtyOf } from './carried-lot';
import {
  closeBodyOf,
  closeReasonProblem,
  defaultCloseReason,
  DIRECT_REASON,
  needsCloseReason,
  projectedJudgment,
  type Disposition,
} from './close-choice';
import { useFillCheck, useFillSave, useFillingLot } from './filling-lot';
import { useVarianceReasons } from './flow-queries';
import { materialShortageOf, wipShortageOf } from './over-check';
import { formatQty, GOOD_QTY_MAX_LENGTH, parseGoodQty, quantityInput } from './quantity-draft';
import { resultCorrectionKeys } from './result-correction-queries';
import { useUomLookup } from './uom-lookup';
import {
  type CloseSessionView,
  planCloseSessions,
  useCloseOpenLots,
  useCloseSequence,
  useCloseSessions,
  useCloseTarget,
  useCloseUninputItems,
} from './wo-close';

const t = messages.productionResult.flow.woClose;
const st = t.sessions;
const ft = t.fill;
const shortageText = messages.productionResult.flow;
const SESSION_CELL_CLASS = ['fit', 'fit', 'fit mid', 'pr-close-where'];

export interface WorkOrderCloseDialogProps {
  workOrderId: number;
  workOrderNo: string;
  workerNo: string | null;
  terminalId: number | null;
  uomLabel: string;
  canInputResult: boolean;
  title?: string;
  lead?: string;
  confirmLabel?: string;
  blockedAction?: ReactNode;
  onClosed: () => void;
  onCancel: () => void;
}

export const wipSourceOperationText = (operation: {
  operationSeq: number;
  processName: string;
  processNameVi?: string | null;
}): string =>
  `${String(operation.operationSeq)} ${localName(operation.processName, operation.processNameVi)}`.trim();

export const WorkOrderCloseDialog = ({
  workOrderId,
  workOrderNo,
  workerNo,
  terminalId,
  uomLabel,
  canInputResult,
  title = t.title(workOrderNo),
  lead,
  confirmLabel = t.confirm,
  blockedAction,
  onClosed,
  onCancel,
}: WorkOrderCloseDialogProps) => {
  const queryClient = useQueryClient();
  const uom = useUomLookup();
  const submitNoteId = useId();
  const fillId = useId();
  const remainderTitleId = useId();
  const reasonTitleId = useId();
  const remarksId = useId();
  const [disposition, setDisposition] = useState<Disposition>('CARRY_OVER');
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [remarks, setRemarks] = useState('');
  const [typedFill, setTypedFill] = useState<string | null>(null);
  const [activeInput, setActiveInput] = useState<'fill' | 'remarks' | null>(null);
  const [isSavingFill, setIsSavingFill] = useState(false);
  const [savedFill, setSavedFill] = useState<string | null>(null);
  const [fillError, setFillError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // blur 에서 닫으면 창 높이가 바뀌어 누르던 단추가 밀리고 클릭이 사라진다.
  useEffect(() => {
    if (activeInput === null) return undefined;

    const closeOnOutsideClick = (event: MouseEvent): void => {
      if (!(event.target instanceof Element)) return;
      if (event.target.id === fillId || event.target.id === remarksId) return;
      if (event.target.closest('.pu-kbd-dock') === null) setActiveInput(null);
    };
    document.addEventListener('click', closeOnOutsideClick);

    return () => {
      document.removeEventListener('click', closeOnOutsideClick);
    };
  }, [activeInput, fillId, remarksId]);

  const target = useCloseTarget(workOrderId, true);
  const openLots = useCloseOpenLots(workOrderId, true);
  const sessions = useCloseSessions(workOrderId, true);
  const uninput = useCloseUninputItems(workOrderId, true);
  const reasons = useVarianceReasons(true);
  const filling = useFillingLot(workOrderId, target.data?.workOrder, canInputResult);
  const saveFill = useFillSave();

  const sequence = useCloseSequence({
    workOrderId,
    workerNo: workerNo ?? '',
    onClosed,
    recheckSessions: async () => {
      const result = await sessions.refetch();
      return result.isError || result.data === undefined
        ? null
        : planCloseSessions(result.data, terminalId);
    },
  });

  const withUnit = (qty: number): string => `${formatQty(qty)} ${uomLabel}`.trim();
  const plan = sessions.data === undefined ? null : planCloseSessions(sessions.data, terminalId);
  const workOrder = target.data?.workOrder;
  const progress = workOrder?.progress;
  const etag = target.data?.etag ?? null;

  const fillLot = filling.data ?? null;
  const asksFill = savedFill === null && fillLot !== null && fillLot.ownQty === 0;
  const carriedQty = fillLot?.carriedQty ?? 0;
  const actualJudgment = progress?.completionJudgmentCode ?? null;
  const fillPrefill =
    carriedQty > 0
      ? String(carriedQty)
      : actualJudgment === 'NORMAL' || actualJudgment === 'OVER'
        ? '0'
        : '';
  const fillValue = typedFill ?? fillPrefill;
  const fillQty = parseGoodQty(fillValue);
  const addedQty = !asksFill || fillQty === 0 ? 0 : addedQtyOf(fillQty, carriedQty);
  const fillProblem = !asksFill
    ? null
    : addedQty === null
      ? ft.needQty
      : addedQty < 0
        ? ft.belowCarried(withUnit(carriedQty))
        : addedQty > 0 && fillQty !== null && fillQty >= fillLot.lotSize
          ? ft.full(withUnit(fillLot.lotSize))
          : null;
  const addsFill = asksFill && fillProblem === null && addedQty !== null && addedQty > 0;
  const fillCheck = useFillCheck(workOrderId, addsFill ? addedQty : null);
  const check = addsFill ? (fillCheck.data ?? null) : null;
  const fillWipShortage = wipShortageOf(check);
  const fillMaterialShortage = materialShortageOf(check);

  const savedGoodQty = progress?.goodQty ?? 0;
  const goodQty = addsFill ? (check?.projectedGoodQty ?? savedGoodQty + addedQty) : savedGoodQty;
  const judgment =
    addsFill && workOrder !== undefined
      ? (check?.completionJudgmentCode ?? projectedJudgment(goodQty, workOrder.orderQty))
      : actualJudgment;
  const variance =
    addsFill && workOrder !== undefined ? workOrder.orderQty - goodQty : progress?.varianceQty;

  const reasonList = reasons.data ?? [];
  const defaultReason = defaultCloseReason({
    judgment,
    saved: workOrder?.completionVarianceReasonCode ?? null,
    suggested: progress?.suggestedVarianceReasonCode ?? null,
    isHandingOver:
      addsFill ||
      (asksFill && addedQty === null) ||
      (fillLot !== null && (fillLot.ownQty > 0 || savedFill !== null)),
    listed: reasonList.map((item) => item.code),
  });
  const effectiveReason = reasonCode ?? defaultReason.code;
  const isReasonSuggested =
    reasonCode === null && defaultReason.isSuggested && effectiveReason !== DIRECT_REASON;
  const choice = { disposition, reasonCode: effectiveReason, remarks };
  const reasonProblem = closeReasonProblem(judgment, choice);
  const needsDisposition = judgment === 'UNDER';
  const needsReason = needsCloseReason(judgment);
  const isDirectReason = needsReason && effectiveReason === DIRECT_REASON;
  const showsRemarks = isDirectReason || (needsDisposition && disposition === 'WRITE_OFF');
  const remarksLabel = isDirectReason ? t.fields.directReason : t.fields.remarks;

  const wipReconcile = workOrder?.wipReconcileResult ?? null;
  const wipShortage =
    wipReconcile !== null && wipReconcile.target && wipReconcile.shortageQty > 0
      ? wipReconcile
      : null;
  const isBusy = isSavingFill || sequence.isSaving;

  const submitBlocked = ((): { text: string; shownAbove: boolean } | null => {
    if (sessions.isPending || sessions.isFetching)
      return { text: st.checking, shownAbove: sessions.isPending };
    if (sessions.isError || plan === null) return { text: st.loadFailed, shownAbove: true };
    if (plan.blockers.length > 0) return { text: st.blocked, shownAbove: true };
    if (target.isPending || target.isFetching)
      return { text: t.loading, shownAbove: target.isPending };
    if (target.isError || etag === null) return { text: t.loadFailed, shownAbove: true };
    if (canInputResult && savedFill === null) {
      if (filling.isPending || filling.isFetching) return { text: ft.checking, shownAbove: false };
      if (filling.isError) return { text: ft.loadFailed, shownAbove: true };
      if (fillProblem !== null)
        return { text: fillProblem, shownAbove: fillProblem !== ft.needQty };
      if (addsFill && fillCheck.isFetching) return { text: ft.checkingQty, shownAbove: false };
      if (fillWipShortage !== null || fillMaterialShortage !== null)
        return { text: ft.shortage, shownAbove: true };
    }
    if (judgment === null) return { text: t.judgmentMissing, shownAbove: true };
    if (reasonProblem !== null)
      return {
        text: reasonProblem === 'reason' ? t.needReason : t.needDirectReason,
        shownAbove: false,
      };
    if (openLots.isPending) return { text: t.openLotsChecking, shownAbove: false };

    return null;
  })();
  const canSubmit = submitBlocked === null && !isBusy;
  const isStuck =
    !isBusy &&
    ((plan !== null && plan.blockers.length > 0) ||
      sessions.isError ||
      target.isError ||
      filling.isError ||
      fillWipShortage !== null ||
      fillMaterialShortage !== null ||
      fillError !== null ||
      sequence.endFailure !== null ||
      sequence.closeError !== null);

  const close = (): void => {
    if (isBusy) return;
    if (savedFill !== null) {
      void queryClient.invalidateQueries({ queryKey: ['production-flow'] });
      void queryClient.invalidateQueries({ queryKey: ['production-result'] });
      void queryClient.invalidateQueries({ queryKey: resultCorrectionKeys.all });
    }
    onCancel();
  };

  const saveFillThenReload = async (lotId: number | null, qty: number, uomId: number) => {
    const fresh = await filling.refetch();
    if (fresh.isError || fresh.data === undefined) return { ok: false as const };
    if (fresh.data === null || fresh.data.lotId !== lotId || fresh.data.ownQty !== 0) {
      setNotice(ft.changed);
      void target.refetch();
      return { ok: false as const };
    }

    const own = plan?.ownSession ?? null;
    const error = await saveFill({
      workOrderId,
      workerNo: workerNo ?? '',
      lotId,
      uomId,
      addedQty: qty,
      session:
        own === null
          ? null
          : {
              workSessionId: own.workSessionId,
              ...(own.equipmentId === undefined ? {} : { equipmentId: own.equipmentId }),
              ...(own.moldId === undefined ? {} : { moldId: own.moldId }),
            },
    });
    if (error !== null) {
      setFillError(error);
      return { ok: false as const };
    }

    setSavedFill(fillValue);
    const reloaded = await target.refetch();
    if (reloaded.isError || reloaded.data === undefined) {
      setNotice(ft.savedNotClosed);
      return { ok: false as const };
    }

    return { ok: true as const, target: reloaded.data };
  };

  const submit = async (): Promise<void> => {
    if (!canSubmit || plan === null || target.data === undefined) return;
    setNotice(null);
    setFillError(null);

    let latest = target.data;
    if (addsFill && addedQty !== null) {
      setIsSavingFill(true);
      const saved = await saveFillThenReload(fillLot.lotId, addedQty, target.data.workOrder.uomId);
      setIsSavingFill(false);
      if (!saved.ok) return;
      latest = saved.target;
    }

    const latestJudgment = latest.workOrder.progress?.completionJudgmentCode ?? null;
    const body = latestJudgment === judgment ? closeBodyOf(latestJudgment, choice) : null;
    if (body === null || latest.etag === null) {
      setNotice(ft.savedNotClosed);
      return;
    }
    sequence.start({ body, etag: latest.etag }, plan.ownSessionId);
  };

  const pressFillKey = (key: PuKey): void => {
    const decimal = uom.decimalScaleOf(workOrder?.uomId) > 0;
    const next = applyKeypadKey(fillValue, key, { decimal });
    if (next.length <= GOOD_QTY_MAX_LENGTH) setTypedFill(next);
  };

  const sessionCells = (row: CloseSessionView): string[] => [
    row.terminalCode ?? st.unknown,
    row.workerName === null || row.workerNo === null
      ? st.unknown
      : st.workerValue(row.workerName, row.workerNo),
    row.isRunning ? st.RUNNING : st.STOPPED,
    row.terminalId === terminalId
      ? st.here(messages.workHoldRegister.title)
      : st.other(messages.workOrderClose.menuPath),
  ];

  const endFailureText =
    sequence.endFailure === 'forbidden'
      ? t.endForbidden
      : sequence.endFailure === 'notFound'
        ? t.endNotFound
        : sequence.endFailure === 'other'
          ? t.endFailed
          : null;
  const uninputItems = uninput.data ?? [];
  const keepsFillLot = addsFill || (asksFill && addedQty === null);
  const isFilledOwnLot = keepsFillLot && carriedQty === 0 && fillLot.lotId !== null;
  const withoutFilledLot = (lotNos: readonly string[]): string[] =>
    keepsFillLot ? lotNos.filter((lotNo) => lotNo !== fillLot.lotNo) : [...lotNos];
  const voided = Math.max(
    0,
    (workOrder?.preIssuedLots?.withoutResultCount ?? 0) - (isFilledOwnLot ? 1 : 0),
  );
  const openLotNos = openLots.isError ? [] : withoutFilledLot(openLots.data?.lotNos ?? []);
  const voidLotNos = openLots.isError ? [] : withoutFilledLot(openLots.data?.voidLotNos ?? []);
  const infoNote = (text: string) => <PuNote>{text}</PuNote>;
  const lotGroup = (groupTitle: string, count: number, lotNos: string[]) => (
    <section className="pu-stack pr-close-lots" aria-label={groupTitle}>
      <div className="pu-label">
        <span>{groupTitle}</span>
        <span className="aside">{t.lotCount(count)}</span>
      </div>
      {lotNos.length > 0 && (
        <ul className="pr-close-lot-box">
          {lotNos.map((lotNo) => (
            <li key={lotNo}>{lotNo}</li>
          ))}
        </ul>
      )}
    </section>
  );
  const retryButton = (onClick: () => void) => (
    <PuButton size="sm" onClick={onClick}>
      {messages.common.retry}
    </PuButton>
  );

  const keyboard =
    activeInput === 'fill' && asksFill ? (
      <PuKeypad
        targetLabel={ft.label}
        decimal={uom.decimalScaleOf(workOrder?.uomId) > 0}
        onKey={pressFillKey}
        onClearAll={() => setTypedFill('')}
      />
    ) : activeInput === 'remarks' && showsRemarks ? (
      <div className="pu-stack" role="group" aria-label={remarksLabel}>
        <div className="pu-keypad-head">
          <span className="pu-keypad-target">
            <b>{remarksLabel}</b>
          </span>
        </div>
        <PuTextKeyboard value={remarks} onChange={setRemarks} />
      </div>
    ) : undefined;

  return (
    <PuDialog
      title={title}
      onClose={close}
      keyboard={keyboard}
      footer={
        <>
          <PuButton disabled={isBusy} onClick={close}>
            {t.cancel}
          </PuButton>
          {isStuck && blockedAction}
          <PuButton
            variant="primary"
            disabled={!canSubmit}
            aria-busy={isBusy || undefined}
            aria-describedby={submitBlocked === null ? undefined : submitNoteId}
            onClick={() => void submit()}
          >
            {confirmLabel}
          </PuButton>
        </>
      }
    >
      <div className="wc-wrap">
        <div className="wc-main">
          {lead !== undefined && <PuNote>{lead}</PuNote>}
          {endFailureText !== null && <PuNote tone="bad">{endFailureText}</PuNote>}
          {sequence.endedButNotClosed && <PuNote tone="warn">{t.endedButNotClosed}</PuNote>}
          {notice !== null && <PuNote tone="warn">{notice}</PuNote>}
          <SaveErrorBanner error={fillError} />
          <SaveErrorBanner error={sequence.endError} />
          <SaveErrorBanner error={sequence.closeError} />

          {sessions.isPending ? (
            <p role="status" className="pu-dialog-text">
              {st.checking}
            </p>
          ) : sessions.isError ? (
            <PuNote tone="bad" action={retryButton(() => void sessions.refetch())}>
              {st.loadFailed}
            </PuNote>
          ) : plan !== null && plan.blockers.length > 0 ? (
            <>
              <PuNote tone="warn">{st.blocked}</PuNote>
              <div className="pu-table-wrap pr-close-sessions">
                <table className="pu-table" aria-label={st.listLabel}>
                  <thead>
                    <tr>
                      <th scope="col" className="fit">
                        {st.terminal}
                      </th>
                      <th scope="col" className="fit">
                        {st.worker}
                      </th>
                      <th scope="col" className="fit mid">
                        {st.state}
                      </th>
                      <th scope="col">{st.where}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.blockers.map((row) => (
                      <tr key={row.workSessionId}>
                        {sessionCells(row).map((cell, index) => (
                          <td key={index} className={SESSION_CELL_CLASS[index]}>
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          {target.isPending ? (
            <p role="status" className="pu-dialog-text">
              {t.loading}
            </p>
          ) : target.isError || target.data === undefined || target.data.etag === null ? (
            <PuNote tone="bad" action={retryButton(() => void target.refetch())}>
              {t.loadFailed}
            </PuNote>
          ) : (
            <>
              <dl className="pu-kv cols2">
                <dt>{t.fields.orderQty}</dt>
                <dd>{withUnit(target.data.workOrder.orderQty)}</dd>
                <dt>{t.fields.goodQty}</dt>
                <dd>{withUnit(goodQty)}</dd>
                <dt>{t.fields.judgment}</dt>
                <dd>
                  {judgment === null ? (
                    '—'
                  ) : (
                    <span
                      className={judgment === 'NORMAL' ? 'pu-chip ok' : 'pu-chip warn'}
                      data-tone={judgment === 'NORMAL' ? 'success' : undefined}
                    >
                      {t.judgments[judgment]}
                    </span>
                  )}
                </dd>
                {variance !== undefined && variance !== 0 && (
                  <>
                    <dt>{variance > 0 ? t.fields.shortfallQty : t.fields.overageQty}</dt>
                    <dd>{withUnit(Math.abs(variance))}</dd>
                  </>
                )}
              </dl>

              {judgment === null && (
                <PuNote tone="bad" action={retryButton(() => void target.refetch())}>
                  {t.judgmentMissing}
                </PuNote>
              )}

              {canInputResult && filling.isError && (
                <PuNote tone="bad" action={retryButton(() => void filling.refetch())}>
                  {ft.loadFailed}
                </PuNote>
              )}

              {fillLot !== null && (asksFill || savedFill !== null) && (
                <PuField label={ft.label} required htmlFor={fillId}>
                  <div className="pr-main-qty pr-close-fill">
                    <PuBigQty
                      id={fillId}
                      size="row"
                      unit={uomLabel}
                      value={savedFill ?? fillValue}
                      inputMode="decimal"
                      autoComplete="off"
                      target={activeInput === 'fill'}
                      disabled={savedFill !== null || isBusy}
                      onFocus={() => setActiveInput('fill')}
                      onClick={() => setActiveInput('fill')}
                      onChange={(event) => setTypedFill(quantityInput(event.target.value))}
                    />
                    <span className="pr-qty-split">
                      {ft.lot(fillLot.position, withUnit(fillLot.lotSize))}
                    </span>
                  </div>
                  {savedFill === null && <span className="pu-help">{ft.help}</span>}
                  {fillProblem !== null && fillProblem !== ft.needQty && (
                    <PuNote tone="bad">{fillProblem}</PuNote>
                  )}
                </PuField>
              )}

              {fillWipShortage !== null && (
                <PuNote tone="bad">
                  {shortageText.wipShortageCheck.lead(
                    withUnit(fillWipShortage.wipInputQty),
                    withUnit(fillWipShortage.projectedProducedQty),
                    withUnit(fillWipShortage.shortageQty),
                  )}
                </PuNote>
              )}
              {fillMaterialShortage !== null && (
                <PuNote tone="bad">
                  <b>
                    {fillMaterialShortage.byInput
                      ? shortageText.materialShortageCheck.inputLead
                      : shortageText.materialShortageCheck.lead}
                  </b>{' '}
                  <span>
                    {fillMaterialShortage.items
                      .map((item) => `${item.itemCode} ${item.itemName}`.trim())
                      .join(', ')}
                  </span>
                </PuNote>
              )}

              {uninputItems.length > 0 && (
                <PuNote tone="warn">
                  <b>{t.uninput(uninputItems.length)}</b>{' '}
                  <span>
                    {uninputItems
                      .map((item) => `${item.itemCode} ${item.itemName}`.trim())
                      .join(', ')}
                  </span>
                </PuNote>
              )}

              {wipShortage !== null && (
                <PuNote tone="warn">
                  <b>
                    {t.wipShortage(
                      `${formatQty(wipShortage.shortageQty)} ${wipShortage.uomCode}`.trim(),
                    )}
                  </b>{' '}
                  <span>
                    {t.wipShortageDetail(
                      formatQty(wipShortage.producedQty),
                      `${formatQty(wipShortage.wipInputQty)} ${wipShortage.uomCode}`.trim(),
                      wipSourceOperationText(wipShortage.sourceOperation),
                    )}
                  </span>
                </PuNote>
              )}

              {needsDisposition && (
                <PuField label={t.fields.remainder} required labelId={remainderTitleId}>
                  <div
                    className="pu-tiles"
                    role="group"
                    aria-labelledby={remainderTitleId}
                    style={{ '--cols': '2' } as CSSProperties}
                  >
                    {(['CARRY_OVER', 'WRITE_OFF'] as const).map((code) => (
                      <button
                        key={code}
                        type="button"
                        className={disposition === code ? 'pu-tile is-on' : 'pu-tile'}
                        aria-pressed={disposition === code}
                        onClick={() => setDisposition(code)}
                      >
                        {t.remainder[code]}
                      </button>
                    ))}
                  </div>
                </PuField>
              )}

              {needsReason && (
                <PuField
                  label={t.fields.reason}
                  required
                  labelId={reasonTitleId}
                  aside={isReasonSuggested ? t.reasonSuggested : undefined}
                >
                  {reasons.isLoading ? (
                    <p role="status" className="pu-dialog-text">
                      {t.reasonsLoading}
                    </p>
                  ) : reasons.isError ? (
                    <PuNote tone="bad">{t.reasonsFailed}</PuNote>
                  ) : reasonList.length === 0 ? (
                    <p className="pu-dialog-text">{t.reasonsEmpty}</p>
                  ) : (
                    <PopSelect
                      aria-labelledby={reasonTitleId}
                      placeholder={t.reasonPlaceholder}
                      options={reasonList.map((item) => ({
                        value: item.code,
                        label:
                          item.code === DIRECT_REASON
                            ? t.directReason
                            : masterName(item, item.codeName),
                      }))}
                      value={effectiveReason}
                      onChange={(value) => setReasonCode(value)}
                    />
                  )}
                </PuField>
              )}

              {showsRemarks && (
                <PuField label={remarksLabel} required={isDirectReason} htmlFor={remarksId}>
                  <PuInput
                    id={remarksId}
                    value={remarks}
                    autoComplete="off"
                    target={activeInput === 'remarks'}
                    onFocus={() => setActiveInput('remarks')}
                    onClick={() => setActiveInput('remarks')}
                    onChange={(event) => setRemarks(event.target.value)}
                  />
                </PuField>
              )}

              {voided > 0 && lotGroup(t.voidedTitle, voided, voidLotNos)}
              {openLotNos.length > 0 && lotGroup(t.openTitle, openLotNos.length, openLotNos)}
              {openLots.isError && infoNote(t.openLotsUnknown)}
              {(openLots.data?.uncheckedCount ?? 0) > 0 &&
                infoNote(t.uncheckedLots(openLots.data?.uncheckedCount ?? 0))}
              <PuNote tone="warn">{t.irreversible}</PuNote>
            </>
          )}
          {submitBlocked !== null && (
            <p
              className={submitBlocked.shownAbove ? 'visually-hidden' : 'field-note'}
              id={submitNoteId}
            >
              {submitBlocked.text}
            </p>
          )}
        </div>
      </div>
    </PuDialog>
  );
};
