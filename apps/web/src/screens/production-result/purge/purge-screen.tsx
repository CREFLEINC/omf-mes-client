import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { usePopIdentity } from '../../../patterns/pop-identity';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCols,
  PuConfirm,
  PuEmpty,
  PuKeypad,
  PuNote,
  PuScreen,
  PuSection,
  applyKeypadKey,
  puToast,
} from '../../../patterns/pop-uniform';
import { toApiError } from '../../../patterns/request';
import { serverReasonOf } from '../../../patterns/server-reason';
import { describeError } from '../../downtime-register/load-error-banner';
import { toClockLabel } from '../../downtime-register/formatting';
import { toOffsetDateTime } from '../../downtime-register/post-request';
import { formatQty } from '../quantity-draft';

import {
  useCancelPurge,
  useCreatePurge,
  usePurgeList,
  usePurgeLots,
  usePurgeReasons,
  purgeAvailableOf,
  type PurgeRow,
} from './purge-api';
import './purge.css';

const t = messages.productionResult.purge;

const MAX_DECIMALS = 3;

/** 오류에 실린 업무 코드들 — 봉투(errors[])로 오면 validation · stateLocked, 아니면 code 하나. */
const codesOf = (error: unknown): string[] => {
  const api = toApiError(error) as { errors?: { code: string }[]; code?: string };
  return [
    ...(api.errors ?? []).map((item) => item.code),
    ...(api.code === undefined ? [] : [api.code]),
  ];
};

const describePurgeError = (error: unknown): string => {
  const api = toApiError(error);
  const codes = codesOf(error);
  if (codes.includes('QTY_EXCEEDED')) {
    const qty = purgeAvailableOf(error);
    return t.errors.exceeded(qty === null ? '' : formatQty(qty));
  }
  if (
    codes.includes('STATE_LOCKED') ||
    codes.includes('ALREADY_CANCELLED') ||
    api.kind === 'stateLocked'
  ) {
    return t.errors.locked;
  }
  /* 단말 범위 · 권한 거절(401)은 서버가 준 까닭(켤 곳 안내 포함)을 그대로 보인다 — 「잠시 뒤 재시도」로 덮지 않는다. */
  const reason = serverReasonOf(api);
  if (
    reason !== null &&
    (api.kind === 'validation' || (api.kind === 'http' && api.status === 401))
  ) {
    return reason;
  }
  return describeError(api);
};

/**
 * 생산 작업 「퍼지」 탭(사용자 결정 2026-12-11) — 수지 LOT 을 고르고 사유 · kg 을 넣어 등록한다.
 *
 * ⭐ 퍼지는 이 작업지시에 남은 LOT 양에서 빠진다(창고 재고는 출고 때 이미 빠졌다 · 서버 회신). 그래서 LOT 마다
 *    「남은 양」을 보이고, 그보다 많이 넣으면 단추를 잠근다.
 * ⛔ 설비는 화면이 싣지 않는다 — 서버가 세션 설비 → 단말 설비 순으로 채운다.
 */
export const PurgeScreen = ({ workOrderId }: { workOrderId: number }) => {
  const lotsTitleId = useId();
  const entryTitleId = useId();
  const historyTitleId = useId();
  const reasonLabelId = useId();
  const qtyId = useId();
  const { workerNo } = usePopIdentity();

  const lots = usePurgeLots(workOrderId);
  const reasons = usePurgeReasons();
  const history = usePurgeList(workOrderId);
  const create = useCreatePurge(workerNo);
  const cancel = useCancelPurge(workerNo);

  const [lotId, setLotId] = useState<number | null>(null);
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [qtyText, setQtyText] = useState('');
  const [cancelTarget, setCancelTarget] = useState<PurgeRow | null>(null);

  const lotRows = lots.data ?? [];
  const lot = lotRows.find((row) => row.lotId === lotId) ?? null;
  const qty = qtyText === '' ? null : Number(qtyText);
  const isOver = lot !== null && qty !== null && qty > lot.remainingQty;
  const canSubmit =
    workerNo !== null &&
    lot !== null &&
    reasonCode !== null &&
    qty !== null &&
    Number.isFinite(qty) &&
    qty > 0 &&
    !isOver &&
    !create.isPending;

  const submit = (): void => {
    if (!canSubmit || lot === null || reasonCode === null || qty === null) return;
    create.mutate(
      {
        workOrderId,
        lotId: lot.lotId,
        purgeQty: qty,
        uomId: lot.uomId,
        reasonCode,
        occurredAt: toOffsetDateTime(new Date()),
      },
      {
        onSuccess: () => {
          puToast(t.saved, 'ok');
          setQtyText('');
        },
        onError: (error) => {
          puToast(describePurgeError(error), 'bad');
        },
      },
    );
  };

  const confirmCancel = (): void => {
    if (cancelTarget === null) return;
    cancel.mutate(cancelTarget.purgeId, {
      onSuccess: () => {
        puToast(t.cancelDone, 'ok');
        setCancelTarget(null);
      },
      onError: (error) => {
        puToast(describePurgeError(error), 'bad');
        setCancelTarget(null);
      },
    });
  };

  /* 최근 것이 위 — 1024 에서는 기록 칸이 좁아 맨 위 몇 줄만 보인다. */
  const historyRows = [...(history.data ?? [])].sort((a, b) =>
    b.occurredAt.localeCompare(a.occurredAt),
  );
  const live = historyRows.filter((row) => row.cancelledAt === null);
  const totalUom = live[0]?.uomCode ?? '';
  const total = live.reduce((sum, row) => sum + row.purgeQty, 0);

  return (
    <PuScreen
      className="purge-u"
      actionBar={
        <PuActionBar>
          <PuButton variant="primary" disabled={!canSubmit} onClick={submit}>
            {t.submit}
          </PuButton>
        </PuActionBar>
      }
    >
      <PuCols variant="lk" className="purge-cols">
        <PuSection
          title={t.lots}
          labelId={lotsTitleId}
          meta={<span className="purge-hint">{t.lotsHint}</span>}
        >
          {lots.isError ? (
            <PuEmpty title={t.lotsFailed} />
          ) : lots.isPending ? null : lotRows.length === 0 ? (
            <PuEmpty title={t.lotsEmpty} />
          ) : (
            <div className="purge-lots" role="group" aria-labelledby={lotsTitleId}>
              {lotRows.map((row) => (
                <button
                  key={row.lotId}
                  type="button"
                  className="purge-lot"
                  aria-pressed={row.lotId === lotId}
                  disabled={row.remainingQty <= 0}
                  onClick={() => {
                    setLotId(row.lotId);
                  }}
                >
                  <span className="purge-lot__name">{row.itemName}</span>
                  <span className="purge-lot__no">{row.lotNo}</span>
                  <span className="purge-lot__left">
                    {t.left(formatQty(row.remainingQty), row.uomCode)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </PuSection>

        <div className="purge-mid">
          <PuSection title={t.entry} labelId={entryTitleId} grow={false}>
            <div className="pu-field">
              <span className="pu-label" id={reasonLabelId}>
                {t.reason}
                <span className="req" aria-hidden>
                  *
                </span>
              </span>
              {reasons.data !== undefined && reasons.data.length === 0 ? (
                <PuNote tone="warn">{t.reasonsEmpty}</PuNote>
              ) : (
                <div className="purge-reasons" role="group" aria-labelledby={reasonLabelId}>
                  {(reasons.data ?? []).map((reason) => (
                    <button
                      key={reason.code}
                      type="button"
                      className="purge-reason"
                      aria-pressed={reason.code === reasonCode}
                      onClick={() => {
                        setReasonCode(reason.code);
                      }}
                    >
                      {reason.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="pu-field">
              <label className="pu-label" htmlFor={qtyId}>
                {t.qty}
                <span className="req" aria-hidden>
                  *
                </span>
              </label>
              <div className="purge-qty">
                <input
                  id={qtyId}
                  className="pu-input num is-target purge-qty__input"
                  inputMode="none"
                  readOnly
                  value={qtyText}
                  placeholder="0"
                  aria-invalid={isOver || undefined}
                />
                <span className="pu-unit">{lot?.uomCode ?? ''}</span>
              </div>
              <span className={isOver ? 'purge-err' : 'purge-sub'}>
                {lot === null
                  ? t.pickLot
                  : isOver
                    ? t.over(formatQty(lot.remainingQty), lot.uomCode)
                    : t.left(formatQty(lot.remainingQty), lot.uomCode)}
              </span>
            </div>
          </PuSection>

          <PuSection
            title={t.history}
            labelId={historyTitleId}
            meta={
              live.length > 0 ? (
                <span className="purge-hint">{t.total(formatQty(total), totalUom)}</span>
              ) : undefined
            }
          >
            {history.isError ? (
              <PuEmpty title={t.historyFailed} />
            ) : historyRows.length === 0 ? (
              history.isPending ? null : (
                <PuEmpty title={t.historyEmpty} />
              )
            ) : (
              <div className="pu-table-wrap">
                <table className="pu-table purge-table" aria-labelledby={historyTitleId}>
                  <thead>
                    <tr>
                      <th className="fit">{t.columns.at}</th>
                      <th className="purge-col-lot">{t.columns.lot}</th>
                      <th className="fit">{t.columns.reason}</th>
                      <th className="fit num">{t.columns.qty}</th>
                      <th className="fit" aria-label={t.cancel} />
                    </tr>
                  </thead>
                  <tbody>
                    {historyRows.map((row) => {
                      const isCancelled = row.cancelledAt !== null;
                      return (
                        <tr key={row.purgeId} data-cancelled={isCancelled || undefined}>
                          <td className="fit">{toClockLabel(row.occurredAt) ?? ''}</td>
                          <td className="purge-col-lot">{row.lotNo}</td>
                          <td className="fit">{row.reasonName}</td>
                          <td className="fit num">
                            {formatQty(row.purgeQty)} {row.uomCode}
                          </td>
                          <td className="fit">
                            {isCancelled ? (
                              <PuChip>{t.cancelled}</PuChip>
                            ) : (
                              <PuButton
                                size="sm"
                                disabled={workerNo === null}
                                onClick={() => {
                                  setCancelTarget(row);
                                }}
                              >
                                {t.cancel}
                              </PuButton>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </PuSection>
        </div>

        <PuSection>
          <PuKeypad
            targetLabel={t.keypadTarget}
            disabled={lot === null}
            onKey={(key) => {
              setQtyText((prev) => applyKeypadKey(prev, key, { maxDecimals: MAX_DECIMALS }));
            }}
            onClearAll={() => {
              setQtyText('');
            }}
          />
        </PuSection>
      </PuCols>

      {cancelTarget !== null && (
        <PuConfirm
          title={t.cancelTitle}
          confirmLabel={t.cancelConfirm}
          cancelLabel={t.cancelKeep}
          busy={cancel.isPending}
          onConfirm={confirmCancel}
          onCancel={() => {
            setCancelTarget(null);
          }}
        >
          {t.cancelBody(
            cancelTarget.lotNo,
            `${formatQty(cancelTarget.purgeQty)} ${cancelTarget.uomCode}`,
          )}
        </PuConfirm>
      )}
    </PuScreen>
  );
};
