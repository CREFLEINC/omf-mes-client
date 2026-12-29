import { isForbidden } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';

import { issuedLotUnitOf } from '../../patterns/lot-unit';
import { PopItemName, PopLotNo } from '../../patterns/pop-lot-no';
import { useAccessiblePopScreens } from '../../patterns/pop-access';
import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopOnline } from '../../patterns/pop-online';
import {
  useReturnLabelPrint,
  type ReturnLabelLot,
} from '../pop-material-return/return-label-print';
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
  PuScrollList,
  PuSection,
  applyKeypadKey,
  puPadInputProps,
  type PuKey,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { toApiError } from '../../patterns/request';
import { describeRecordError } from '../material-input-scan/record-error';
import { readWorkOrderId } from '../material-input-scan/screen-params';
import {
  POP_LOT_RETURN_DESTINATION,
  canTransfer,
  findIssuedLot,
  isInProcessProductionLot,
  issuedLotsOf,
  parseReturnQty,
  returnQtyProblemOf,
  returnableOf,
  returnGuideOf,
  transferLinesOf,
  workOrderStateOf,
  type IssuedLotRow,
  type TransferLine,
} from './lines';
import { useFieldReturnCancel, useFieldReturnCreate, useLotReturnCreate } from './mutations';
import {
  useFieldReturnLots,
  useFieldReturnTransfers,
  useFieldReturnWorkOrder,
  useFieldReturnWorkOrders,
} from './queries';
import { ScrapDialog } from './scrap-dialog';
import { TransferTo, type Transferred } from './transfer';
import './uniform.css';
import { localName } from '../../patterns/master-name';

const words = () => messages.fieldReturn;
const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const withUnit = (qty: number, uom: string | undefined): string =>
  uom === undefined || uom === '' ? qtyFormat.format(qty) : `${qtyFormat.format(qty)} ${uom}`;

export const FIELD_RETURN_SCREEN_CODE = 'P-02-16';

export const fieldReturnErrorText = (cause: unknown, fallback: string): string => {
  const error = toApiError(cause);
  if (!isForbidden(error) && (error.kind === 'http' || error.kind === 'conflict')) {
    const message = error.message ?? '';
    if (message.trim() !== '') return message;
  }
  const text = describeRecordError(cause);
  return text === '' ? fallback : text;
};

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
          <PuScrollList key={query} label={t.chooseTitle} revealKey={picked}>
            <ul className="pu-list pfr-list is-two" aria-label={t.chooseTitle}>
              {items.map((workOrder) => {
                const state = workOrderStateOf(workOrder);
                return (
                  <li key={workOrder.workOrderId} data-scroll-row={workOrder.workOrderId}>
                    <button
                      type="button"
                      className={`pu-item${picked === workOrder.workOrderId ? ' is-selected' : ''}`}
                      aria-pressed={picked === workOrder.workOrderId}
                      onClick={() => {
                        setPicked(workOrder.workOrderId);
                      }}
                    >
                      <span className="pu-item-top">
                        <b className="name">
                          {workOrder.itemName ?? workOrder.itemCode ?? workOrder.workOrderNo}
                        </b>
                        <span className="chips">
                          <PuChip tone={state === 'open' ? 'idle' : 'warn'}>
                            {state === 'open' ? t.chips.open : t.chips.notFinalized}
                          </PuChip>
                        </span>
                      </span>
                      <span className="pu-item-sub">
                        {workOrder.itemName !== undefined && <span>{workOrder.itemCode}</span>}
                        <span>{workOrder.workOrderNo}</span>
                        <span>{localName(workOrder.processName, workOrder.processNameVi)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </PuScrollList>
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
  lotReturn: boolean;
  scrapReason?: string;
  /** 반납 라벨(#2772) — 자재 LOT 반납에만 있다. `labelFailed` 면 줄에 [다시 인쇄] 를 보인다. */
  labelLot?: ReturnLabelLot;
  labelFailed?: boolean;
}

const ReturnLots = ({ workOrderId, onChange }: { workOrderId: number; onChange: () => void }) => {
  const t = words();
  const tt = t.transfer;
  const { workerNo, terminalCode, plantId } = usePopIdentity();
  const isOnline = usePopOnline();
  const labels = useReturnLabelPrint(workerNo, plantId ?? null);
  const workOrder = useFieldReturnWorkOrder(workOrderId);
  const state = workOrder.data === undefined ? null : workOrderStateOf(workOrder.data);
  const lots = useFieldReturnLots(
    workOrderId,
    workOrder.isError || (state !== null && state !== 'finalized'),
  );
  const create = useFieldReturnCreate();
  const lotReturn = useLotReturnCreate();
  const cancel = useFieldReturnCancel();
  const transfers = useFieldReturnTransfers(workOrderId);
  const scanRef = useRef<HTMLInputElement>(null);

  const [scanText, setScanText] = useState('');
  const [selected, setSelected] = useState<IssuedLotRow | null>(null);
  const [qtyText, setQtyText] = useState('');
  const [error, setError] = useState<{ title: string; detail?: string } | null>(null);
  const [done, setDone] = useState<{ text: string; detail?: string } | null>(null);
  const [mine, setMine] = useState<Registered[]>([]);
  const [cancelling, setCancelling] = useState<Registered | null>(null);
  const [transferLot, setTransferLot] = useState<IssuedLotRow | null>(null);
  const [sent, setSent] = useState<Transferred[]>([]);
  const [cancellingTransfer, setCancellingTransfer] = useState<TransferLine | null>(null);
  const [scrapLot, setScrapLot] = useState<IssuedLotRow | null>(null);

  const rows = issuedLotsOf(lots.data ?? []);
  const unitOfLotNo = (lotNo: string) =>
    issuedLotUnitOf({ lotNo, lotTypeCode: rows.find((row) => row.lotNo === lotNo)?.lotTypeCode });
  const current =
    selected === null ? null : (rows.find((row) => row.lotId === selected.lotId) ?? selected);
  const returnable = current === null ? 0 : returnableOf(current);
  const guide = current === null ? 0 : returnGuideOf(current);
  const problem = current === null ? null : returnQtyProblemOf(qtyText, returnable);
  const finalized = state === 'finalized';
  const isBusy = create.isPending || lotReturn.isPending || cancel.isPending || labels.isPrinting;
  const l = t.label;

  /** 반납 라벨 인쇄 — 실패해도 반납은 그대로 두고 그 줄에 [다시 인쇄] 를 남긴다. */
  const printLabel = async (
    adjustmentId: number,
    labelLot: ReturnLabelLot,
    headline?: string,
  ): Promise<void> => {
    const [result] = await labels.print([labelLot]);
    const printed = result?.outcome === 'printed';
    setMine((list) =>
      list.map((item) =>
        item.adjustmentId === adjustmentId ? { ...item, labelFailed: !printed } : item,
      ),
    );
    const outcome = printed
      ? l.printed(labelLot.lotNo)
      : result?.message
        ? l.failed(result.message)
        : l.failedNoReason;
    setDone(headline === undefined ? { text: outcome } : { text: headline, detail: outcome });
  };
  const r = t.lotReturn;
  const currentIsLotReturn = current !== null && isInProcessProductionLot(current);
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
  const canOpenScrap =
    current !== null &&
    !isInProcessProductionLot(current) &&
    returnable > 0 &&
    workerNo !== null &&
    isOnline &&
    !finalized &&
    !isBusy;
  const s = t.scrap;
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
    // 자재 LOT 은 실적 기준 남은 양을 기본값으로 채운다 — 짐작값이 없거나 0 이면 비워 둔다(omf-all-around#514).
    const suggested = returnGuideOf(row);
    setQtyText(
      !isInProcessProductionLot(row) && row.leftoverQty !== undefined && suggested > 0
        ? String(suggested)
        : '',
    );
    setError(null);
    setDone(null);
  };

  const submitScan = (value: string): void => {
    setScanText('');
    setDone(null);
    if (lots.data === undefined) {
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
    if (isInProcessProductionLot(current)) {
      const place = r.inProcess;
      lotReturn.mutate(
        {
          workOrderId,
          lotId: current.lotId,
          qty,
          destination: POP_LOT_RETURN_DESTINATION,
          workerNo,
        },
        {
          onSuccess: (record) => {
            const text = withUnit(qty, current.uomCode);
            setDone({ text: r.done(current.lotNo, text, place) });
            setMine((list) => [
              ...list,
              {
                adjustmentId: record.adjustmentId,
                lotNo: current.lotNo,
                qtyText: text,
                lotReturn: true,
              },
            ]);
            setSelected(null);
            setQtyText('');
            setError(null);
          },
          onError: (cause) => {
            setError({ title: fieldReturnErrorText(cause, r.failed) });
          },
        },
      );
      return;
    }
    create.mutate(
      { workOrderId, lotId: current.lotId, qty, workerNo },
      {
        onSuccess: (record) => {
          const text = withUnit(qty, current.uomCode);
          const labelLot: ReturnLabelLot = {
            lotId: current.lotId,
            lotNo: current.lotNo,
            itemCode: current.itemCode,
            itemName: current.itemName,
            qty,
          };
          setDone({ text: t.done(current.lotNo, text), detail: l.printing });
          setMine((list) => [
            ...list,
            {
              adjustmentId: record.adjustmentId,
              lotNo: current.lotNo,
              qtyText: text,
              lotReturn: false,
              labelLot,
            },
          ]);
          setSelected(null);
          setQtyText('');
          setError(null);
          void printLabel(record.adjustmentId, labelLot, t.done(current.lotNo, text));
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
      <PuButton
        disabled={!canOpenScrap}
        onClick={() => {
          if (current !== null) setScrapLot(current);
        }}
      >
        {s.open}
      </PuButton>
      <PuButton variant="primary" icon="check" disabled={!canSubmit} onClick={submit}>
        {currentIsLotReturn
          ? lotReturn.isPending
            ? r.submitting
            : r.submit
          : create.isPending
            ? t.submitting
            : t.submit}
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
            text: tt.done(record.lotNo, withUnit(record.qty, record.uomCode), record.workOrderNo),
          });
          setTransferLot(null);
          setSelected(null);
          setQtyText('');
          setError(null);
        }}
      />
    );

  const pressQtyKey = (key: PuKey): void => {
    setQtyText((text) => applyKeypadKey(text, key, { decimal: true }));
  };
  const clearQty = (): void => {
    setQtyText('');
  };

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
                    {done.text}
                    {done.detail !== undefined && <small> {done.detail}</small>}
                  </PuNote>
                )}
                <div className="pfr-lots-head">{t.lotsTitle}</div>
                {lots.isError ? (
                  <PuNote tone="bad">{t.lotsFailed}</PuNote>
                ) : lots.data === undefined ? null : rows.length === 0 ? (
                  <PuEmpty title={t.noLots} />
                ) : (
                  <PuScrollList label={t.lotsTitle} revealKey={current?.lotId ?? null}>
                    <ul className="pu-list pfr-list" aria-label={t.lotsTitle}>
                      {rows.map((row) => (
                        <li key={row.lotId} data-scroll-row={row.lotId}>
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
                              <PopItemName className="name" text={row.itemName} />
                              <span className="pfr-returnable">
                                {isInProcessProductionLot(row)
                                  ? r.returnable(withUnit(returnableOf(row), row.uomCode))
                                  : t.returnable(withUnit(returnGuideOf(row), row.uomCode))}
                              </span>
                            </span>
                            <span className="pu-item-sub">
                              <PopLotNo lotNo={row.lotNo} inline unit={issuedLotUnitOf(row)} />
                              <span>
                                {[
                                  isInProcessProductionLot(row)
                                    ? r.lotLine(
                                        row.itemCode,
                                        qtyFormat.format(row.issuedQty),
                                        qtyFormat.format(row.returnedQty),
                                      )
                                    : t.lotLine(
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
                                  row.transferBlockedReason === undefined
                                    ? null
                                    : t.transferBlocked[row.transferBlockedReason],
                                ]
                                  .filter((part) => part !== null)
                                  .join(' ')}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </PuScrollList>
                )}
                {mine.length > 0 && (
                  <section className="pfr-mine" aria-label={t.mineTitle}>
                    <div className="pfr-lots-head">{t.mineTitle}</div>
                    <ul className="pfr-mine-list">
                      {mine.map((item) => (
                        <li key={item.adjustmentId}>
                          <span>
                            {item.scrapReason === undefined
                              ? t.mineLine(item.lotNo, item.qtyText)
                              : s.mineLine(item.lotNo, item.qtyText, item.scrapReason)}
                          </span>
                          {item.labelFailed === true && item.labelLot !== undefined && (
                            <PuButton
                              size="sm"
                              icon="print"
                              aria-label={l.retryOf(item.lotNo)}
                              disabled={isBusy}
                              onClick={() => {
                                if (item.labelLot !== undefined)
                                  void printLabel(item.adjustmentId, item.labelLot);
                              }}
                            >
                              {l.retry}
                            </PuButton>
                          )}
                          <PuButton
                            size="sm"
                            aria-label={
                              item.scrapReason !== undefined
                                ? s.undoOf(item.lotNo)
                                : item.lotReturn
                                  ? r.cancelOf(item.lotNo)
                                  : t.cancelOf(item.lotNo)
                            }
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
                            <span className="pfr-transfer-lot">
                              <PopLotNo lotNo={line.lotNo} inline unit={unitOfLotNo(line.lotNo)} />
                            </span>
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

          <PuSection
            title={currentIsLotReturn ? r.qtyLabel : t.qtyLabel}
            className="pfr-qty"
            split
            disabled={current === null}
          >
            {current === null ? (
              <PuNote>{t.noLot}</PuNote>
            ) : (
              <div className="pfr-qty-main">
                <PuField label={currentIsLotReturn ? r.qtyLabel : t.qtyLabel} required>
                  <div className="pu-row">
                    <PuInput
                      value={qtyText}
                      aria-label={currentIsLotReturn ? r.qtyLabel : t.qtyLabel}
                      numeric
                      target
                      need={qtyText === ''}
                      {...puPadInputProps({
                        onKey: pressQtyKey,
                        onClearAll: clearQty,
                        disabled: isBusy || finalized,
                      })}
                    />
                    <span className="pu-unit">{current.uomCode ?? ''}</span>
                  </div>
                </PuField>
                <span className="pfr-hint">
                  {currentIsLotReturn
                    ? r.qtyHint(withUnit(returnable, current.uomCode), r.inProcess)
                    : t.qtyHint(withUnit(guide, current.uomCode))}
                </span>
                {problem === 'over' && (
                  <PuNote tone="bad">
                    {currentIsLotReturn
                      ? r.over(qtyFormat.format(returnable))
                      : t.over(qtyFormat.format(returnable))}
                  </PuNote>
                )}
              </div>
            )}
            <div
              onMouseDown={(event) => {
                event.preventDefault();
              }}
            >
              <PuKeypad
                targetLabel={current === null ? null : currentIsLotReturn ? r.qtyLabel : t.qtyLabel}
                showTarget={false}
                decimal
                disabled={current === null || isBusy || finalized}
                onKey={pressQtyKey}
                onClearAll={clearQty}
              />
            </div>
          </PuSection>
        </PuCols>
      </PuScreen>

      {cancelling !== null && workerNo !== null && (
        <PuConfirm
          title={
            cancelling.scrapReason !== undefined
              ? s.cancelTitle
              : cancelling.lotReturn
                ? r.cancelTitle
                : t.cancelTitle
          }
          confirmLabel={
            cancelling.scrapReason !== undefined
              ? s.cancelConfirm
              : cancelling.lotReturn
                ? r.cancelConfirm
                : t.cancelConfirm
          }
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
                  setDone(
                    target.scrapReason !== undefined
                      ? { text: s.undone(target.lotNo) }
                      : target.lotReturn
                        ? { text: r.cancelled(target.lotNo) }
                        : { text: t.cancelled(target.lotNo), detail: l.cancelHint },
                  );
                  setCancelling(null);
                },
                onError: (cause) => {
                  setError({
                    title: fieldReturnErrorText(
                      cause,
                      target.scrapReason !== undefined ? s.undoFailed : t.cancelFailed,
                    ),
                  });
                  setCancelling(null);
                },
              },
            );
          }}
        >
          {cancelling.scrapReason !== undefined
            ? s.cancelBody(cancelling.lotNo, cancelling.qtyText)
            : cancelling.lotReturn
              ? r.cancelBody(cancelling.lotNo, cancelling.qtyText)
              : t.cancelBody(cancelling.lotNo, cancelling.qtyText)}
        </PuConfirm>
      )}

      {scrapLot !== null && (
        <ScrapDialog
          workOrderId={workOrderId}
          workerNo={workerNo}
          canSubmit={isOnline && !finalized}
          lot={scrapLot}
          leftQty={returnableOf(scrapLot)}
          onClose={() => {
            setScrapLot(null);
          }}
          onDone={(record) => {
            const text = withUnit(record.qty, scrapLot.uomCode);
            setDone({ text: s.done(scrapLot.lotNo, text) });
            setMine((list) => [
              ...list,
              {
                adjustmentId: record.adjustmentId,
                lotNo: scrapLot.lotNo,
                qtyText: text,
                lotReturn: false,
                scrapReason: record.reasonName,
              },
            ]);
            setScrapLot(null);
            setSelected(null);
            setQtyText('');
            setError(null);
          }}
        />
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
                  setDone({ text: tt.cancelled(target.lotNo) });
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
          {tt.cancelBody(
            cancellingTransfer.lotNo,
            withUnit(cancellingTransfer.qty, cancellingTransfer.uomCode),
          )}
        </PuConfirm>
      )}
    </>
  );
};
