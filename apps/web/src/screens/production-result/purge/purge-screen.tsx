import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { PopItemName, PopLotNo } from '../../../patterns/pop-lot-no';
import { usePopIdentity } from '../../../patterns/pop-identity';
import {
  PuActionBar,
  PuBigQty,
  PuButton,
  PuChip,
  PuCols,
  PuConfirm,
  PuEmpty,
  PuKeypad,
  PuNote,
  PuScreen,
  PuScrollList,
  PuSection,
  applyKeypadKey,
  puPadInputProps,
  puToast,
  type PuKey,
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
  usePurgeLots,
  usePurgeReasons,
  purgeAvailableOf,
  type PurgeRow,
} from './purge-api';
import { usePurgeList } from '../../../patterns/pop-purge-list';
import './purge.css';

const t = messages.productionResult.purge;

const MAX_DECIMALS = 3;

const codesOf = (error: unknown): string[] => {
  const api = toApiError(error) as { errors?: { code: string }[]; code?: string };
  return [
    ...(api.errors ?? []).map((item) => item.code),
    ...(api.code === undefined ? [] : [api.code]),
  ];
};

const describePurgeError = (error: unknown, uomCode: string): string => {
  const api = toApiError(error);
  const codes = codesOf(error);
  if (codes.includes('QTY_EXCEEDED')) {
    const qty = purgeAvailableOf(error);
    return t.errors.exceeded(qty === null ? '' : `${formatQty(qty)} ${uomCode}`);
  }
  if (
    codes.includes('STATE_LOCKED') ||
    codes.includes('ALREADY_CANCELLED') ||
    api.kind === 'stateLocked'
  ) {
    return t.errors.locked;
  }
  const reason = serverReasonOf(api);
  if (
    reason !== null &&
    (api.kind === 'validation' || (api.kind === 'http' && api.status === 401))
  ) {
    return reason;
  }
  return describeError(api);
};

const sharedUomCodeOf = (rows: readonly { uomCode: string }[]): string => {
  const codes = new Set(rows.map((row) => row.uomCode));
  return codes.size === 1 ? (rows[0]?.uomCode ?? '') : '';
};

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
  const entryUomCode = lot?.uomCode ?? sharedUomCodeOf(lotRows);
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
          puToast(describePurgeError(error, lot.uomCode), 'bad');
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
        puToast(describePurgeError(error, cancelTarget.uomCode), 'bad');
        setCancelTarget(null);
      },
    });
  };

  const historyRows = [...(history.data ?? [])].sort((a, b) =>
    b.occurredAt.localeCompare(a.occurredAt),
  );
  const live = historyRows.filter((row) => row.cancelledAt === null);
  const totalUom = live[0]?.uomCode ?? '';
  const total = live.reduce((sum, row) => sum + row.purgeQty, 0);

  const pressQtyKey = (key: PuKey): void => {
    setQtyText((prev) => applyKeypadKey(prev, key, { maxDecimals: MAX_DECIMALS }));
  };
  const clearQty = (): void => {
    setQtyText('');
  };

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
            <PuScrollList label={t.lots} revealKey={lotId}>
              <div className="purge-lots" role="group" aria-labelledby={lotsTitleId}>
                {lotRows.map((row) => (
                  <button
                    key={row.lotId}
                    type="button"
                    className="purge-lot"
                    data-scroll-row={row.lotId}
                    aria-pressed={row.lotId === lotId}
                    disabled={row.remainingQty <= 0}
                    onClick={() => {
                      setLotId(row.lotId);
                    }}
                  >
                    <PopItemName as="span" className="purge-lot__name" text={row.itemName} />
                    <span className="purge-lot__left">
                      {t.left(formatQty(row.remainingQty), row.uomCode)}
                    </span>
                    <span className="purge-lot__no">
                      <PopLotNo lotNo={row.lotNo} inline />
                    </span>
                  </button>
                ))}
              </div>
            </PuScrollList>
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
                <PuScrollList label={t.reason} className="purge-reason-list" revealKey={reasonCode}>
                  <div className="pu-picks" role="group" aria-labelledby={reasonLabelId}>
                    {(reasons.data ?? []).map((reason) => (
                      <button
                        key={reason.code}
                        type="button"
                        className="pu-pick"
                        data-scroll-row={reason.code}
                        aria-pressed={reason.code === reasonCode}
                        onClick={() => {
                          setReasonCode(reason.code);
                        }}
                      >
                        {reason.name}
                      </button>
                    ))}
                  </div>
                </PuScrollList>
              )}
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
              <PuScrollList label={t.history} className="table">
                <table className="pu-table lg purge-table" aria-labelledby={historyTitleId}>
                  <thead>
                    <tr>
                      <th>{t.columns.at}</th>
                      <th>{t.columns.lot}</th>
                      <th>{t.columns.reason}</th>
                      <th>{t.columns.qty}</th>
                      <th aria-label={t.cancel} />
                    </tr>
                  </thead>
                  <tbody>
                    {historyRows.map((row) => {
                      const isCancelled = row.cancelledAt !== null;
                      return (
                        <tr
                          key={row.purgeId}
                          data-scroll-row={row.purgeId}
                          data-cancelled={isCancelled || undefined}
                        >
                          <td data-align="center">{toClockLabel(row.occurredAt) ?? ''}</td>
                          <td>
                            <PopLotNo lotNo={row.lotNo} inline />
                          </td>
                          <td title={row.reasonName}>{row.reasonName}</td>
                          <td className="num" data-align="end">
                            {formatQty(row.purgeQty)} {row.uomCode}
                          </td>
                          <td data-align="center">
                            {isCancelled ? (
                              <PuChip>{t.cancelled}</PuChip>
                            ) : (
                              <PuButton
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
              </PuScrollList>
            )}
          </PuSection>
        </div>

        <PuSection
          title={
            <label htmlFor={qtyId}>
              {t.qty}{' '}
              <span className="purge-req" aria-hidden>
                *
              </span>
            </label>
          }
        >
          <PuBigQty
            id={qtyId}
            target={lot !== null}
            need={isOver}
            unit={entryUomCode}
            placeholder="0"
            value={qtyText}
            {...puPadInputProps({
              onKey: pressQtyKey,
              onClearAll: clearQty,
              disabled: lot === null,
            })}
          />
          <span className={isOver ? 'purge-err' : 'purge-sub'}>
            {lot === null
              ? t.pickLot
              : isOver
                ? t.over(formatQty(lot.remainingQty), lot.uomCode)
                : t.left(formatQty(lot.remainingQty), lot.uomCode)}
          </span>
          <PuKeypad
            targetLabel={t.keypadTarget}
            showTarget={false}
            disabled={lot === null}
            onKey={pressQtyKey}
            onClearAll={clearQty}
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
