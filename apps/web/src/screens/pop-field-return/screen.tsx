import { isForbidden } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';

import { useAccessiblePopScreens } from '../../patterns/pop-access';
import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopOnline } from '../../patterns/pop-online';
import { POP_HOME_PATH } from '../../patterns/pop-screen-catalog';
import {
  PuActionBar,
  PuBand,
  PuButton,
  PuChip,
  PuCols,
  PuConfirm,
  PuEmpty,
  PuField,
  PuInput,
  PuKeypad,
  PuNote,
  PuScanField,
  PuScreen,
  PuSection,
  applyKeypadKey,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { toApiError } from '../../patterns/request';
import { describeRecordError } from '../material-input-scan/record-error';
import { readWorkOrderId } from '../material-input-scan/screen-params';
import {
  canTransfer,
  findIssuedLot,
  issuedLotsOf,
  parseReturnQty,
  returnQtyProblemOf,
  returnableOf,
  transferLinesOf,
  workOrderStateOf,
  type IssuedLotRow,
  type TransferLine,
} from './lines';
import { useFieldReturnCancel, useFieldReturnCreate } from './mutations';
import {
  useFieldReturnLots,
  useFieldReturnTransfers,
  useFieldReturnWorkOrder,
  useFieldReturnWorkOrders,
} from './queries';
import { TransferTo, type Transferred } from './transfer';
import './uniform.css';
import { localName } from '../../patterns/master-name';

/* 부를 때 읽는다 — 단말 언어를 모듈이 실릴 때 붙잡지 않는다. */
const words = () => messages.fieldReturn;
const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const withUnit = (qty: number, uom: string | undefined): string =>
  uom === undefined || uom === '' ? qtyFormat.format(qty) : `${qtyFormat.format(qty)} ${uom}`;

export const FIELD_RETURN_SCREEN_CODE = 'P-02-16';

/**
 * 거절 문구 — 서버 문구 그대로(계약 §3: 「이 W/O 로 나간 양보다 많이 … (가능 n)」 · 「최종 마감된 작업지시라 반납 처리할
 * 수 없습니다.」 등). 409 처럼 `errors[]` 없이 `message` 만 오는 거절도 그 글을 보인다. 권한 · 연결은 공용 문구.
 */
export const fieldReturnErrorText = (cause: unknown, fallback: string): string => {
  const error = toApiError(cause);
  if (!isForbidden(error) && (error.kind === 'http' || error.kind === 'conflict')) {
    const message = error.message ?? '';
    if (message.trim() !== '') return message;
  }
  const text = describeRecordError(error);
  return text === '' ? fallback : text;
};

/**
 * `P-02-16` 반납 처리(POP · 피처 020 이야기 4 · 시안 ⑤). 생산 묶음 하위 탭(재작업 실적 등록 · 자재 불량 등록 옆).
 *
 * ```
 * ① W/O 고르기(주소 workOrderId 로 넘어오면 건너뜀)
 * ② ┌ W/O 띠: 번호 · 공정 · 품목 · 상태 ─────────────────────────────┐
 *    │ [자재 LOT 스캔]            │ 반납 수량 *                        │
 *    │ 이 작업지시로 나간 자재 LOT │ [  15 ] EA  반납 가능 100 EA       │
 *    │  LOT · 출고 · 반납 · 반납 가능 │ [키패드]                          │
 *    └ 작업 줄: [W/O 바꾸기]          [다음 작업지시로 넘기기] [반납 처리] ┘
 * ③ 다음 작업지시로 넘기기 — 받을 작업지시 · 넘길 수량(`transfer.tsx`)
 * ```
 *
 * ⭐ 재고는 움직이지 않는다 — 그 W/O 소모 계산에서만 반납으로 잡힌다. 창고로 가져간 자재는 창고가 019 반납 입고로 받는다.
 * ⭐ 「반납 가능」(`can_return_material`) 단말만 — 서버 화면 정책이 거르고, 주소로 들어와도 홈으로 보낸다(019 와 같다).
 * ⛔ 오프라인 대기열은 없다 — 오프라인이면 막고 관리웹에서 대신 등록할 수 있다고 알린다.
 */
export const PopFieldReturnScreen = () => {
  const access = useAccessiblePopScreens();
  const decided = access.state === 'ready' || access.state === 'empty';

  if (decided && !access.screens.some((screen) => screen.code === FIELD_RETURN_SCREEN_CODE)) {
    return <Navigate to={POP_HOME_PATH} replace />;
  }

  return <FieldReturnWork />;
};

const FieldReturnWork = () => {
  const [searchParams] = useSearchParams();
  const [workOrderId, setWorkOrderId] = useState<number | null>(() =>
    readWorkOrderId(searchParams),
  );
  const t = words();

  return (
    <main className="pop-ui pfr-screen" aria-label={t.title}>
      <h1 className="pfr-title">{t.title}</h1>
      {workOrderId === null ? (
        <ChooseWorkOrder onChoose={setWorkOrderId} />
      ) : (
        <ReturnLots
          workOrderId={workOrderId}
          onChange={() => {
            setWorkOrderId(null);
          }}
        />
      )}
    </main>
  );
};

/** ① W/O 고르기 — 진행 · 마감(최종 마감 전). 번호 일부로 거른다. */
const ChooseWorkOrder = ({ onChoose }: { onChoose: (workOrderId: number) => void }) => {
  const t = words();
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const list = useFieldReturnWorkOrders(query);
  const items = list.data?.items ?? [];

  return (
    <PuScreen
      className="pfr-body"
      actionBar={
        <PuActionBar label={t.title}>
          <PuButton
            variant="primary"
            disabled={picked === null}
            onClick={() => {
              if (picked !== null) onChoose(picked);
            }}
          >
            {t.next}
          </PuButton>
        </PuActionBar>
      }
    >
      <PuSection title={t.chooseTitle} className="pfr-choose">
        <PuSearchBox label={t.searchLabel} value={query} onChange={setQuery} />
        {list.isPending ? (
          <PuNote live>{t.loadingWorkOrders}</PuNote>
        ) : list.isError ? (
          <PuNote tone="bad">{t.workOrdersFailed}</PuNote>
        ) : items.length === 0 ? (
          list.data.partial ? (
            <PuNote tone="bad">{t.workOrdersFailed}</PuNote>
          ) : (
            <PuEmpty title={t.noWorkOrders} hint={t.noWorkOrdersHint} />
          )
        ) : (
          <ul className="pu-list pfr-list" aria-label={t.chooseTitle}>
            {items.map((workOrder) => {
              const state = workOrderStateOf(workOrder);
              return (
                <li key={workOrder.workOrderId}>
                  <button
                    type="button"
                    className={`pu-item${picked === workOrder.workOrderId ? ' is-selected' : ''}`}
                    aria-pressed={picked === workOrder.workOrderId}
                    onClick={() => {
                      setPicked(workOrder.workOrderId);
                    }}
                  >
                    <span className="pu-item-top">
                      <span className="no">{workOrder.workOrderNo}</span>
                      <span className="chips">
                        <PuChip tone={state === 'open' ? 'idle' : 'warn'}>
                          {state === 'open' ? t.chips.open : t.chips.notFinalized}
                        </PuChip>
                      </span>
                    </span>
                    <span className="pu-item-sub">
                      {[
                        workOrder.itemCode,
                        workOrder.itemName,
                        localName(workOrder.processName, workOrder.processNameVi),
                      ]
                        .filter((part) => part !== undefined && part !== null && part !== '')
                        .join(' ')}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {list.data?.partial === true && items.length > 0 && (
          <PuNote tone="warn">{t.workOrdersPartial}</PuNote>
        )}
        <p className="pfr-note">{t.chooseNote}</p>
      </PuSection>
    </PuScreen>
  );
};

interface Registered {
  adjustmentId: number;
  lotNo: string;
  qtyText: string;
}

/** ② LOT 스캔 · 수량 · 등록 · 내 등록 취소 · ③ 넘기기로 들어가는 자리. */
const ReturnLots = ({ workOrderId, onChange }: { workOrderId: number; onChange: () => void }) => {
  const t = words();
  const tt = t.transfer;
  const { workerNo, terminalCode } = usePopIdentity();
  const isOnline = usePopOnline();
  const workOrder = useFieldReturnWorkOrder(workOrderId);
  const state = workOrder.data === undefined ? null : workOrderStateOf(workOrder.data);
  /*
   * W/O 단건을 못 읽어도(단말 읽기 범위 등) 출고 LOT 은 따로 묻는다 — 반납 가능 여부는 등록 때 서버가 다시 본다.
   * 최종 마감으로 읽힌 W/O 만 묻지 않는다.
   */
  const lots = useFieldReturnLots(
    workOrderId,
    workOrder.isError || (state !== null && state !== 'finalized'),
  );
  const create = useFieldReturnCreate();
  const cancel = useFieldReturnCancel();
  const transfers = useFieldReturnTransfers(workOrderId);
  const scanRef = useRef<HTMLInputElement>(null);

  const [scanText, setScanText] = useState('');
  const [selected, setSelected] = useState<IssuedLotRow | null>(null);
  const [qtyText, setQtyText] = useState('');
  const [error, setError] = useState<{ title: string; detail?: string } | null>(null);
  /* 끝난 일의 알림 한 줄과 덧말 — 반납은 「창고에서 반납 입고」까지, 넘김은 재고가 그대로라는 것만 말한다. */
  const [done, setDone] = useState<{ text: string; detail: string } | null>(null);
  const [mine, setMine] = useState<Registered[]>([]);
  const [cancelling, setCancelling] = useState<Registered | null>(null);
  /* ③ 넘기기 — 넘길 LOT 을 들고 있는 동안 그 단계를 그린다. */
  const [transferLot, setTransferLot] = useState<IssuedLotRow | null>(null);
  const [sent, setSent] = useState<Transferred[]>([]);
  const [cancellingTransfer, setCancellingTransfer] = useState<TransferLine | null>(null);

  const rows = issuedLotsOf(lots.data ?? []);
  /* 등록 뒤 다시 읽은 줄로 고른 LOT 을 바꿔 든다(반납 가능 양이 줄었다). */
  const current =
    selected === null ? null : (rows.find((row) => row.lotId === selected.lotId) ?? selected);
  const returnable = current === null ? 0 : returnableOf(current);
  const problem = current === null ? null : returnQtyProblemOf(qtyText, returnable);
  const finalized = state === 'finalized';
  const isBusy = create.isPending || cancel.isPending;
  const canSubmit =
    current !== null && problem === null && workerNo !== null && isOnline && !finalized && !isBusy;
  const workOrderNo = workOrder.data?.workOrderNo ?? '';
  const canOpenTransfer =
    current !== null &&
    canTransfer(current) &&
    workerNo !== null &&
    isOnline &&
    !finalized &&
    !isBusy;
  /*
   * 이 작업지시의 넘김 — 서버 기록을 읽었으면 그것(넘긴 것 · 넘겨받은 것), 못 읽었으면(단말 읽기 범위 밖) 이 화면에서
   * 방금 넘긴 것만. 취소는 이 단말이 등록한 넘김에만 둔다.
   */
  const sentIds = new Set(sent.map((item) => item.adjustmentId));
  const transferLines: TransferLine[] =
    transfers.data === undefined
      ? sent.map((item) => ({
          adjustmentId: item.adjustmentId,
          lotNo: item.lotNo,
          qty: item.qty,
          uomCode: item.uomCode,
          direction: 'out' as const,
          otherWorkOrderNo: item.workOrderNo,
          mine: true,
        }))
      : transferLinesOf(transfers.data, workOrderId, terminalCode ?? null).map((line) => ({
          ...line,
          mine: line.mine || (line.direction === 'out' && sentIds.has(line.adjustmentId)),
        }));

  useEffect(() => {
    if (!isBusy) scanRef.current?.focus();
  }, [isBusy]);

  const pick = (row: IssuedLotRow): void => {
    setSelected(row);
    setQtyText('');
    setError(null);
    setDone(null);
  };

  const submitScan = (value: string): void => {
    setScanText('');
    setDone(null);
    if (lots.data === undefined) {
      /* 목록을 아직(또는 못) 읽었으면 「출고되지 않았다」고 말하지 않는다. */
      setSelected(null);
      setError({ title: lots.isError ? t.lotsFailed : t.lotsLoading });
      return;
    }
    const found = findIssuedLot(lots.data, value);
    if (found === null) {
      setSelected(null);
      setError({ title: t.notIssued, detail: t.notIssuedDetail(value.trim(), workOrderNo) });
      return;
    }
    pick(found);
  };

  const submit = (): void => {
    const qty = parseReturnQty(qtyText);
    if (current === null || qty === null || workerNo === null || !canSubmit) return;
    create.mutate(
      { workOrderId, lotId: current.lotId, qty, workerNo },
      {
        onSuccess: (record) => {
          const text = withUnit(qty, current.uomCode);
          setDone({ text: t.done(current.lotNo, text), detail: t.doneDetail });
          setMine((list) => [
            ...list,
            { adjustmentId: record.adjustmentId, lotNo: current.lotNo, qtyText: text },
          ]);
          setSelected(null);
          setQtyText('');
          setError(null);
        },
        onError: (cause) => {
          setError({ title: fieldReturnErrorText(cause, t.failed) });
        },
      },
    );
  };

  const band = (
    <PuBand
      label={t.band.workOrder}
      title={t.band.workOrder}
      no={workOrderNo}
      items={[
        {
          label: t.band.process,
          value: localName(workOrder.data?.processName, workOrder.data?.processNameVi) ?? '',
        },
        { label: t.band.item, value: workOrder.data?.itemCode ?? '' },
        { label: t.band.status, value: state === null ? '' : t.states[state] },
      ]}
    />
  );

  const actionBar = (
    <PuActionBar
      label={t.title}
      lead={
        <PuButton icon="swap" disabled={isBusy} onClick={onChange}>
          {t.changeWorkOrder}
        </PuButton>
      }
    >
      <PuButton
        disabled={!canOpenTransfer}
        onClick={() => {
          if (current !== null) setTransferLot(current);
        }}
      >
        {tt.open}
      </PuButton>
      <PuButton variant="primary" icon="check" disabled={!canSubmit} onClick={submit}>
        {create.isPending ? t.submitting : t.submit}
      </PuButton>
    </PuActionBar>
  );

  if (transferLot !== null)
    return (
      <TransferTo
        workOrderId={workOrderId}
        lot={transferLot}
        band={band}
        errorText={fieldReturnErrorText}
        onBack={() => {
          setTransferLot(null);
        }}
        onDone={(record) => {
          setSent((list) => [...list, record]);
          setDone({
            text: tt.done(
              record.lotNo,
              withUnit(record.qty, record.uomCode),
              record.workOrderNo,
            ),
            detail: tt.doneDetail,
          });
          setTransferLot(null);
          setSelected(null);
          setQtyText('');
          setError(null);
        }}
      />
    );

  return (
    <>
      <PopWorkerMissingBanner workerNo={workerNo} />
      <PuScreen className="pfr-body" band actionBar={actionBar}>
        {band}
        <PuCols variant="k2">
          <PuSection label={t.title} className="pfr-work" bodyClassName="pfr-work-body">
            {workOrder.isError && <PuNote tone="bad">{t.workOrderFailed}</PuNote>}
            {finalized ? (
              <PuNote tone="bad">
                {t.finalized} <small>{t.finalizedDetail}</small>
              </PuNote>
            ) : (
              <>
                {!isOnline && (
                  <PuNote tone="bad">
                    {t.offline} <small>{t.offlineDetail}</small>
                  </PuNote>
                )}
                <PuScanField
                  label={t.scanLabel}
                  value={scanText}
                  done={current !== null}
                  error={
                    error === null ? undefined : (
                      <>
                        {error.title}
                        {error.detail === undefined ? null : <small> {error.detail}</small>}
                      </>
                    )
                  }
                  disabled={isBusy || !isOnline}
                  manual={{ label: t.manualLabel }}
                  inputRef={scanRef}
                  onChange={(value) => {
                    setScanText(value);
                    setError(null);
                  }}
                  onSubmit={submitScan}
                />
                {done !== null && (
                  <PuNote tone="ok" live>
                    {done.text} <small>{done.detail}</small>
                  </PuNote>
                )}
                <div className="pfr-lots-head">{t.lotsTitle}</div>
                {lots.isError ? (
                  <PuNote tone="bad">{t.lotsFailed}</PuNote>
                ) : lots.data === undefined ? null : rows.length === 0 ? (
                  <PuEmpty title={t.noLots} />
                ) : (
                  <ul className="pu-list pfr-list" aria-label={t.lotsTitle}>
                    {rows.map((row) => (
                      <li key={row.lotId}>
                        <button
                          type="button"
                          className={`pu-item${current?.lotId === row.lotId ? ' is-selected' : ''}`}
                          aria-pressed={current?.lotId === row.lotId}
                          disabled={isBusy || !isOnline}
                          onClick={() => {
                            pick(row);
                          }}
                        >
                          <span className="pu-item-top">
                            <span className="no">{row.lotNo}</span>
                            <span className="pfr-returnable">
                              {t.returnable(withUnit(returnableOf(row), row.uomCode))}
                            </span>
                          </span>
                          <span className="pu-item-sub">
                            {[
                              t.lotLine(
                                row.itemCode,
                                qtyFormat.format(row.issuedQty),
                                qtyFormat.format(row.returnedQty),
                              ),
                              row.transferredInQty > 0
                                ? t.lotReceived(qtyFormat.format(row.transferredInQty))
                                : null,
                              row.transferredOutQty > 0
                                ? t.lotTransferred(qtyFormat.format(row.transferredOutQty))
                                : null,
                            ]
                              .filter((part) => part !== null)
                              .join(' ')}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {mine.length > 0 && (
                  <section className="pfr-mine" aria-label={t.mineTitle}>
                    <div className="pfr-lots-head">{t.mineTitle}</div>
                    <ul className="pfr-mine-list">
                      {mine.map((item) => (
                        <li key={item.adjustmentId}>
                          <span>{t.mineLine(item.lotNo, item.qtyText)}</span>
                          <PuButton
                            size="sm"
                            aria-label={t.cancelOf(item.lotNo)}
                            disabled={isBusy}
                            onClick={() => {
                              setCancelling(item);
                            }}
                          >
                            {t.cancel}
                          </PuButton>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {transferLines.length > 0 && (
                  <section className="pfr-mine" aria-label={tt.listTitle}>
                    <div className="pfr-lots-head">{tt.listTitle}</div>
                    <ul className="pfr-mine-list">
                      {transferLines.map((line) => (
                        <li key={line.adjustmentId}>
                          <span className="pfr-transfer-line">
                            <PuChip tone={line.direction === 'out' ? 'info' : 'ok'}>
                              {line.direction === 'out' ? tt.sent : tt.received}
                            </PuChip>
                            <span className="pfr-transfer-lot">{line.lotNo}</span>
                            <span className="pfr-returnable">
                              {withUnit(line.qty, line.uomCode)}
                            </span>
                            <span className="pfr-transfer-wo">
                              {line.direction === 'out'
                                ? tt.toWorkOrder(line.otherWorkOrderNo)
                                : tt.fromWorkOrder(line.otherWorkOrderNo)}
                            </span>
                          </span>
                          {line.mine && (
                            <PuButton
                              size="sm"
                              aria-label={tt.cancelOf(line.lotNo)}
                              disabled={isBusy}
                              onClick={() => {
                                setCancellingTransfer(line);
                              }}
                            >
                              {t.cancel}
                            </PuButton>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </PuSection>

          <PuSection title={t.qtyLabel} className="pfr-qty" split disabled={current === null}>
            {current === null ? (
              <PuNote>{t.noLot}</PuNote>
            ) : (
              <div className="pfr-qty-main">
                <PuField label={t.qtyLabel} required>
                  <div className="pu-row">
                    <PuInput
                      value={qtyText}
                      aria-label={t.qtyLabel}
                      numeric
                      target
                      need={qtyText === ''}
                      inputMode="none"
                      readOnly
                    />
                    <span className="pu-unit">{current.uomCode ?? ''}</span>
                  </div>
                </PuField>
                <span className="pfr-hint">{t.qtyHint(withUnit(returnable, current.uomCode))}</span>
                {problem === 'over' && (
                  <PuNote tone="bad">{t.over(qtyFormat.format(returnable))}</PuNote>
                )}
              </div>
            )}
            <div
              onMouseDown={(event) => {
                event.preventDefault();
              }}
            >
              <PuKeypad
                targetLabel={current === null ? null : t.qtyLabel}
                showTarget={false}
                decimal
                disabled={current === null || isBusy || finalized}
                onKey={(key) => {
                  setQtyText((text) => applyKeypadKey(text, key, { decimal: true }));
                }}
                onClearAll={() => {
                  setQtyText('');
                }}
              />
            </div>
          </PuSection>
        </PuCols>
      </PuScreen>

      {cancelling !== null && workerNo !== null && (
        <PuConfirm
          title={t.cancelTitle}
          confirmLabel={t.cancelConfirm}
          cancelLabel={t.cancelClose}
          busy={cancel.isPending}
          onCancel={() => {
            setCancelling(null);
          }}
          onConfirm={() => {
            const target = cancelling;
            cancel.mutate(
              { workOrderId, adjustmentId: target.adjustmentId, workerNo },
              {
                onSuccess: () => {
                  setMine((list) =>
                    list.filter((item) => item.adjustmentId !== target.adjustmentId),
                  );
                  setDone({ text: t.cancelled(target.lotNo), detail: t.doneDetail });
                  setCancelling(null);
                },
                onError: (cause) => {
                  setError({ title: fieldReturnErrorText(cause, t.cancelFailed) });
                  setCancelling(null);
                },
              },
            );
          }}
        >
          {t.cancelBody(cancelling.lotNo, cancelling.qtyText)}
        </PuConfirm>
      )}

      {cancellingTransfer !== null && workerNo !== null && (
        <PuConfirm
          title={tt.cancelTitle}
          confirmLabel={tt.cancelConfirm}
          cancelLabel={t.cancelClose}
          busy={cancel.isPending}
          onCancel={() => {
            setCancellingTransfer(null);
          }}
          onConfirm={() => {
            const target = cancellingTransfer;
            cancel.mutate(
              { workOrderId, adjustmentId: target.adjustmentId, workerNo },
              {
                onSuccess: () => {
                  setSent((list) =>
                    list.filter((item) => item.adjustmentId !== target.adjustmentId),
                  );
                  setDone({ text: tt.cancelled(target.lotNo), detail: tt.doneDetail });
                  setCancellingTransfer(null);
                },
                onError: (cause) => {
                  setError({ title: fieldReturnErrorText(cause, tt.cancelFailed) });
                  setCancellingTransfer(null);
                },
              },
            );
          }}
        >
          {tt.cancelBody(cancellingTransfer.lotNo, withUnit(cancellingTransfer.qty, cancellingTransfer.uomCode))}
        </PuConfirm>
      )}
    </>
  );
};
