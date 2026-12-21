import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router';

import { localName, masterName } from '../../patterns/master-name';
import { SaveErrorBanner } from '../../patterns/master';
import { PopSelect } from '../../patterns/pop-select';
import {
  PuButton,
  PuDialog,
  PuField,
  PuInput,
  PuNote,
  PuTextKeyboard,
  puToast,
} from '../../patterns/pop-uniform';
import type { FlowGateVerdict } from './flow-gating';
import { useVarianceReasons } from './flow-queries';
import { formatQty } from './quantity-draft';
import {
  CLOSABLE_STATUSES,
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
const SESSION_CELL_CLASS = ['fit', 'fit', 'fit mid', 'pr-close-where'];

type WorkOrderClose = components['schemas']['WorkOrderClose'];
type Disposition = NonNullable<WorkOrderClose['remainderDispositionCode']>;

export interface WorkOrderCloseActionProps {
  workOrderId: number;
  workOrderNo: string;
  statusCode: string;
  workerNo: string | null;
  terminalId: number | null;
  gate: FlowGateVerdict;
  isOnline: boolean;
  pendingCount: number;
  uomLabel: string;
  variant?: 'filled' | 'outlined';
  reasonId?: string;
  onClosed?: () => void;
}

export type CloseBlockInput = Pick<
  WorkOrderCloseActionProps,
  'gate' | 'statusCode' | 'isOnline' | 'pendingCount' | 'workerNo'
>;

export const blockedReason = (props: CloseBlockInput): string | null => {
  if (props.gate === 'unidentified') return t.blocked.unidentified;
  if (props.gate === 'denied') {
    return t.blocked.denied(messages.workOrderClose.menuPath, messages.terminalProcessMap.menuPath);
  }
  if (props.gate === 'checking') return t.blocked.checking;
  if (props.gate === 'unavailable') return t.blocked.unavailable;
  if (props.statusCode === 'CANCELLED') return t.blocked.cancelled;
  if (!CLOSABLE_STATUSES.includes(props.statusCode)) return t.blocked.status;
  if (!props.isOnline) return t.blocked.offline;
  if (props.pendingCount > 0) return t.blocked.pending(props.pendingCount);
  if (props.workerNo === null || props.workerNo.trim() === '')
    return messages.popChrome.workerMissing;

  return null;
};

export const wipSourceOperationText = (operation: {
  operationSeq: number;
  processName: string;
  processNameVi?: string | null;
}): string =>
  `${String(operation.operationSeq)} ${localName(operation.processName, operation.processNameVi)}`.trim();

export const WorkOrderCloseAction = (props: WorkOrderCloseActionProps) => {
  const { workOrderId, workOrderNo, workerNo, terminalId, uomLabel } = props;
  const navigate = useNavigate();
  const noteId = useId();
  const submitNoteId = useId();
  const remainderTitleId = useId();
  const reasonTitleId = useId();
  const remarksId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [disposition, setDisposition] = useState<Disposition | null>(null);
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [remarks, setRemarks] = useState('');
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const target = useCloseTarget(workOrderId, isOpen);
  const openLots = useCloseOpenLots(workOrderId, isOpen);
  const sessions = useCloseSessions(workOrderId, isOpen);
  const uninput = useCloseUninputItems(workOrderId, isOpen);
  const reasons = useVarianceReasons(isOpen);

  const sequence = useCloseSequence({
    workOrderId,
    workerNo: workerNo ?? '',
    onClosed: () => {
      if (props.onClosed !== undefined) {
        props.onClosed();
        return;
      }
      puToast(t.done(workOrderNo));
      void navigate('/pop/work-start');
    },
    recheckSessions: async () => {
      const result = await sessions.refetch();
      return result.isError || result.data === undefined
        ? null
        : planCloseSessions(result.data, terminalId);
    },
  });

  if (props.statusCode === 'CLOSED') return null;

  const reason = blockedReason(props);
  const plan = sessions.data === undefined ? null : planCloseSessions(sessions.data, terminalId);
  const workOrder = target.data?.workOrder;
  const progress = workOrder?.progress;
  const judgment = progress?.completionJudgmentCode ?? null;
  const savedReason = workOrder?.completionVarianceReasonCode ?? null;
  const suggestedReason = progress?.suggestedVarianceReasonCode ?? null;
  const reasonList = reasons.data ?? [];
  const isListed = (code: string | null): code is string =>
    code !== null && reasonList.some((item) => item.code === code);
  const isReasonSuggested =
    reasonCode === null && !isListed(savedReason) && isListed(suggestedReason);
  const effectiveReason =
    reasonCode ??
    (isListed(savedReason) ? savedReason : isReasonSuggested ? suggestedReason : null);
  const wipReconcile = workOrder?.wipReconcileResult ?? null;
  const wipShortage =
    wipReconcile !== null && wipReconcile.target && wipReconcile.shortageQty > 0
      ? wipReconcile
      : null;
  const needsDisposition = judgment === 'UNDER';
  const showKeyboard = keyboardOpen && needsDisposition && disposition === 'WRITE_OFF';
  const needsReason = judgment === 'UNDER' || judgment === 'OVER';
  const missing =
    judgment === null
      ? t.judgmentMissing
      : needsDisposition && disposition === null
        ? t.needRemainder
        : needsReason && effectiveReason === null
          ? t.needReason
          : null;

  const body = (): WorkOrderClose | null => {
    if (judgment === null || missing !== null) return null;
    if (judgment === 'NORMAL') return {};
    if (judgment === 'OVER') return { reasonCode: effectiveReason ?? '' };

    const trimmed = remarks.trim();
    return {
      remainderDispositionCode: disposition ?? 'CARRY_OVER',
      reasonCode: effectiveReason ?? '',
      ...(disposition === 'WRITE_OFF' && trimmed !== '' ? { remarks: trimmed } : {}),
    };
  };
  const etag = target.data?.etag ?? null;
  const submitBlocked = ((): { text: string; shownAbove: boolean } | null => {
    if (sessions.isPending || sessions.isFetching)
      return { text: st.checking, shownAbove: sessions.isPending };
    if (sessions.isError || plan === null) return { text: st.loadFailed, shownAbove: true };
    if (plan.blockers.length > 0) return { text: st.blocked, shownAbove: true };
    if (target.isPending || target.isFetching)
      return { text: t.loading, shownAbove: target.isPending };
    if (target.isError || etag === null) return { text: t.loadFailed, shownAbove: true };
    if (judgment === null) return { text: t.judgmentMissing, shownAbove: true };
    if (missing !== null) return { text: missing, shownAbove: true };
    if (openLots.isPending) return { text: t.openLotsChecking, shownAbove: false };

    return null;
  })();
  const submitBlockedReason = submitBlocked?.text ?? null;
  const canSubmit = submitBlockedReason === null && !sequence.isSaving;

  const close = () => {
    if (sequence.isSaving) return;
    setIsOpen(false);
    setKeyboardOpen(false);
    sequence.reset();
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
  const variance = progress?.varianceQty;
  const voided = workOrder?.preIssuedLots?.withoutResultCount ?? 0;
  const uninputItems = uninput.data ?? [];
  const openLotNos = openLots.isError ? [] : (openLots.data?.lotNos ?? []);
  const voidLotNos = openLots.isError ? [] : (openLots.data?.voidLotNos ?? []);
  const infoNote = (text: string) => <PuNote>{text}</PuNote>;
  const lotGroup = (title: string, count: number, lotNos: string[]) => (
    <section className="pu-stack pr-close-lots" aria-label={title}>
      <div className="pu-label">
        <span>{title}</span>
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

  return (
    <>
      {reason === null ? (
        <PuButton
          variant={props.variant === 'filled' ? 'primary' : 'default'}
          aria-describedby={props.reasonId}
          onClick={() => setIsOpen(true)}
        >
          {t.button}
        </PuButton>
      ) : props.reasonId !== undefined ? (
        <PuButton
          variant={props.variant === 'filled' ? 'primary' : 'default'}
          disabled
          aria-describedby={props.reasonId}
        >
          {t.button}
        </PuButton>
      ) : (
        <div className="field-cell">
          <PuButton disabled aria-describedby={noteId}>
            {t.button}
          </PuButton>
          <span id={noteId} className="field-note">
            {reason}
          </span>
        </div>
      )}

      {isOpen && (
        <PuDialog
          title={t.title(workOrderNo)}
          onClose={close}
          keyboard={
            needsDisposition ? (
              showKeyboard ? (
                <div className="pu-stack" role="group" aria-label={t.fields.remarks}>
                  <div className="pu-keypad-head">
                    <span className="pu-keypad-target">
                      <b>{t.fields.remarks}</b>
                    </span>
                  </div>
                  <PuTextKeyboard value={remarks} onChange={setRemarks} />
                </div>
              ) : null
            ) : undefined
          }
          footer={
            <>
              <PuButton disabled={sequence.isSaving} onClick={close}>
                {t.cancel}
              </PuButton>
              <PuButton
                variant="primary"
                disabled={!canSubmit}
                aria-busy={sequence.isSaving || undefined}
                aria-describedby={submitBlockedReason === null ? undefined : submitNoteId}
                onClick={() => {
                  const next = body();
                  if (next === null || plan === null || etag === null || !canSubmit) return;
                  sequence.start({ body: next, etag }, plan.ownSessionId);
                }}
              >
                {t.confirm}
              </PuButton>
            </>
          }
        >
          <div className="wc-wrap">
            <div className="wc-main">
              {endFailureText !== null && <PuNote tone="bad">{endFailureText}</PuNote>}
              {sequence.endedButNotClosed && <PuNote tone="warn">{t.endedButNotClosed}</PuNote>}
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
                  <dl className="pu-kv">
                    <dt>{t.fields.orderQty}</dt>
                    <dd>{`${formatQty(target.data.workOrder.orderQty)} ${uomLabel}`.trim()}</dd>
                    <dt>{t.fields.goodQty}</dt>
                    <dd>{`${formatQty(progress?.goodQty ?? 0)} ${uomLabel}`.trim()}</dd>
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
                        <dd>{`${formatQty(Math.abs(variance))} ${uomLabel}`.trim()}</dd>
                      </>
                    )}
                  </dl>

                  {judgment === null && (
                    <PuNote tone="bad" action={retryButton(() => void target.refetch())}>
                      {t.judgmentMissing}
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
                            label: masterName(item, item.codeName),
                          }))}
                          value={effectiveReason}
                          onChange={(value) => setReasonCode(value)}
                        />
                      )}
                    </PuField>
                  )}

                  {needsDisposition && disposition === 'WRITE_OFF' && (
                    <PuField label={t.fields.remarks} htmlFor={remarksId}>
                      <PuInput
                        id={remarksId}
                        value={remarks}
                        autoComplete="off"
                        target={showKeyboard}
                        onFocus={() => setKeyboardOpen(true)}
                        onBlur={() => setKeyboardOpen(false)}
                        onChange={(event) => setRemarks(event.target.value)}
                      />
                    </PuField>
                  )}

                  {voided > 0 && lotGroup(t.voidedTitle, voided, voidLotNos)}
                  {openLotNos.length > 0 && lotGroup(t.openTitle, openLotNos.length, openLotNos)}
                  {openLots.isError && infoNote(t.openLotsUnknown)}
                  {(openLots.data?.uncheckedCount ?? 0) > 0 &&
                    infoNote(t.uncheckedLots(openLots.data?.uncheckedCount ?? 0))}
                  {/* 되돌릴 수 없음 안내(시안 문구 그대로) — 주의 노랑. */}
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
      )}
    </>
  );
};
