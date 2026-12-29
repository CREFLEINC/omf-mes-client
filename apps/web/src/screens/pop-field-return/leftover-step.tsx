import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { shortLotNoOf } from '../../patterns/lot-short-no';
import { issuedLotUnitOf } from '../../patterns/lot-unit';
import { PopItemName, PopLotNo } from '../../patterns/pop-lot-no';
import { localName } from '../../patterns/master-name';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  useReturnLabelPrint,
  type ReturnLabelLot,
} from '../pop-material-return/return-label-print';
import { usePopOnline } from '../../patterns/pop-online';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCount,
  PuDialog,
  PuEmpty,
  PuIcon,
  PuInput,
  PuKeypad,
  PuNote,
  PuScreen,
  PuScrollList,
  PuSection,
  applyKeypadKey,
  puPadInputProps,
  puToast,
  type PuKey,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import {
  afterScrap,
  defaultTargetIdOf,
  leftQtyOf,
  leftoverChoiceOf,
  leftoverLotsOf,
  leftoverProblemOf,
  leftoverQtyTextOf,
  lotTailOf,
  scrappedAll,
  targetsUnionOf,
  transferableLot,
  returnQtyTextOf,
  type LeftoverChoice,
  type LeftoverLot,
} from './leftover';
import {
  hasUntransferredQty,
  POP_LOT_RETURN_DESTINATION,
  isInProcessProductionLot,
  parseReturnQty,
  type TransferTarget,
} from './lines';
import {
  useFieldReturnCancel,
  useFieldReturnCreate,
  useLotReturnCreate,
  useTransferCreate,
  useTransferPlanSettle,
} from './mutations';
import {
  useFieldReturnLots,
  useFieldReturnWorkOrder,
  useScrapReasons,
  useTransferTargetsOfLots,
} from './queries';
import { ScrapDialog, reasonNameOf, type ScrapRecord } from './scrap-dialog';
import { fieldReturnErrorText } from './screen';
import { TARGET_STATUS, TargetRow } from './transfer';
import './uniform.css';

const words = () => messages.fieldReturn;
const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const withUnit = (qty: number, uom: string): string =>
  uom === '' ? qtyFormat.format(qty) : `${qtyFormat.format(qty)} ${uom}`;

const NO_LOTS: readonly LeftoverLot[] = [];

interface Done {
  itemName: string;
  lotNo: string;
  lotTypeCode: string;
  qty: number;
  uomCode: string;
}

interface LotReturned extends Done {
  place: string;
}

/** 창고로 반납한 LOT(#2772) — 반납 기록 수량과 반납 라벨 인쇄 결과. */
interface Returned {
  lot: LeftoverLot;
  qty: number;
  labelFailed: boolean;
}

export const LeftoverMaterialStep = ({
  workOrderId,
  onLeave,
}: {
  workOrderId: number;
  onLeave: () => void;
}) => {
  const t = words().leftover;
  const { workerNo, plantId } = usePopIdentity();
  const isOnline = usePopOnline();
  const workOrder = useFieldReturnWorkOrder(workOrderId);
  const lotsQuery = useFieldReturnLots(workOrderId, true);
  const [lotsAtOpen, setLotsAtOpen] = useState<readonly LeftoverLot[] | null>(null);
  useEffect(() => {
    if (lotsAtOpen === null && lotsQuery.data !== undefined)
      setLotsAtOpen(leftoverLotsOf(lotsQuery.data));
  }, [lotsAtOpen, lotsQuery.data]);
  const [scraps, setScraps] = useState<readonly ScrapRecord[]>([]);
  const lots = (lotsAtOpen ?? NO_LOTS).map((lot) =>
    afterScrap(
      lot,
      scraps.filter((record) => record.lotId === lot.lotId).reduce((sum, r) => sum + r.qty, 0),
    ),
  );
  const targetQueries = useTransferTargetsOfLots(
    workOrderId,
    lots.map((lot) => lot.lotId),
  );
  const create = useTransferCreate();
  const lotReturn = useLotReturnCreate();
  const fieldReturn = useFieldReturnCreate();
  const labels = useReturnLabelPrint(workerNo, plantId ?? null);
  /** 반납 등록된 LOT(#2772) — 다시 등록하지 않고, 처리 방식 · 수량을 잠그며, 인쇄 · 결과의 기준이다. */
  const returnedRef = useRef<Map<number, { lot: LeftoverLot; qty: number }>>(new Map());
  const [registered, setRegistered] = useState<ReadonlySet<number>>(new Set());
  const printedRef = useRef<Map<number, boolean>>(new Map());
  const settle = useTransferPlanSettle();
  const undoScrap = useFieldReturnCancel();
  const scrapReasons = useScrapReasons(scraps.length > 0);

  const [pickedTarget, setPickedTarget] = useState<number | null>(null);
  const [choices, setChoices] = useState<Readonly<Record<number, LeftoverChoice>>>({});
  const [typed, setTyped] = useState<Readonly<Record<number, string>>>({});
  const [selected, setSelected] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [scrapLotId, setScrapLotId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const doneRef = useRef<Map<number, Done>>(new Map());
  const [result, setResult] = useState<{
    transferred: Done[];
    returned: Returned[];
    lotReturned: LotReturned[];
  } | null>(null);

  const noLots = lotsAtOpen !== null && lotsAtOpen.length === 0;
  const workOrderNo = workOrder.data?.workOrderNo ?? '';
  useEffect(() => {
    if (!noLots) return;
    puToast(t.nothingLeft(workOrderNo === '' ? `#${String(workOrderId)}` : workOrderNo));
    onLeave();
  }, [noLots, onLeave, t, workOrderId, workOrderNo]);

  const targetsByLot = new Map(
    lots.map((lot, index) => [lot.lotId, targetQueries[index]?.data] as const),
  );
  const union = targetsUnionOf([...targetsByLot.values()].map((data) => data?.items ?? []));
  const targetsLoaded = targetQueries.every((query) => !query.isPending);
  const targetId =
    pickedTarget ??
    (targetsLoaded ? defaultTargetIdOf(lots, union, workOrder.data?.plannedStartAt) : null);
  const target = union.find((item) => item.workOrderId === targetId) ?? null;
  const accepts = (lot: LeftoverLot): boolean =>
    target !== null &&
    (targetsByLot.get(lot.lotId)?.items ?? []).some(
      (item) => item.workOrderId === target.workOrderId,
    );

  const rows = lots.map((lot) => {
    const canTransfer = transferableLot(lot, accepts(lot));
    const choice = leftoverChoiceOf(lot, canTransfer, choices[lot.lotId]);
    const qtyText =
      typed[lot.lotId] ??
      (choice === 'return'
        ? returnQtyTextOf(lot)
        : leftoverQtyTextOf(lot, lots, targetsByLot.get(lot.lotId)?.surplusQty));
    return { lot, canTransfer, choice, qtyText, spent: scrappedAll(lot) };
  });
  const activeRows = rows.filter((row) => !row.spent);
  const transferRows = activeRows.filter((row) => row.choice === 'transfer');
  const returnRows = activeRows.filter((row) => row.choice === 'return');
  const lotReturnRows = activeRows.filter((row) => row.choice === 'lotReturn');
  const current = activeRows.find((row) => row.lot.lotId === selected) ?? activeRows[0] ?? null;
  const problem = leftoverProblemOf(activeRows);
  const uomCode = current?.lot.uomCode ?? lots[0]?.uomCode ?? '';

  const process = localName(workOrder.data?.processName, workOrder.data?.processNameVi) ?? '';
  const targetStatus = target === null ? undefined : TARGET_STATUS[target.statusCode];
  const targetStart = target === null ? null : formatPlantDateTime(target.plannedStartAt);
  const flow = (
    <div className="plm-flow" role="group" aria-label={t.title}>
      <div className="plm-flow-wo">
        <span className="plm-flow-label">{t.closedWorkOrder}</span>
        <span className="plm-flow-no">{workOrderNo}</span>
        <span className="plm-flow-sub">
          {process !== '' && <span>{process}</span>}
          {workOrder.data?.itemCode !== undefined && <span>{workOrder.data.itemCode}</span>}
        </span>
      </div>
      <PuIcon name="arrow" className="plm-flow-arrow" />
      <div className="plm-flow-wo grow">
        <span className="plm-flow-label">{t.target}</span>
        {target !== null ? (
          <>
            <span className="plm-flow-no">{target.workOrderNo}</span>
            <span className="plm-flow-sub">
              {targetStart !== null && <span>{words().transfer.plannedStart(targetStart)}</span>}
              {targetStatus !== undefined && (
                <PuChip tone={targetStatus.tone}>
                  {messages.workStart.list.status[targetStatus.key]}
                </PuChip>
              )}
              <span>{words().transfer.required(withUnit(target.requiredQty, uomCode))}</span>
            </span>
          </>
        ) : (
          <span className="plm-flow-none">
            {targetsLoaded ? t.noTarget : words().transfer.loading}
          </span>
        )}
      </div>
      <PuButton
        disabled={busy || union.length === 0}
        onClick={() => {
          setPickerOpen(true);
        }}
      >
        {t.changeTarget}
      </PuButton>
    </div>
  );

  const confirm = async (): Promise<void> => {
    if (workerNo === null || !isOnline || busy) return;
    if (problem !== null) {
      const r = words().lotReturn;
      setSelected(rows.find((row) => row.lot.lotNo === problem.lotNo)?.lot.lotId ?? null);
      setError(
        problem.kind === 'empty'
          ? problem.choice === 'lotReturn'
            ? r.needQty(problem.lotNo)
            : problem.choice === 'return'
              ? t.needReturnQty(problem.lotNo)
              : t.needQty(problem.lotNo)
          : problem.choice === 'lotReturn'
            ? r.over(qtyFormat.format(problem.limitQty))
            : problem.choice === 'return'
              ? words().over(qtyFormat.format(problem.limitQty))
              : words().transfer.over(qtyFormat.format(problem.limitQty)),
      );
      return;
    }
    setBusy(true);
    setError(null);
    for (const row of lotReturnRows) {
      if (doneRef.current.has(row.lot.lotId)) continue;
      const qty = parseReturnQty(row.qtyText) ?? 0;
      try {
        await lotReturn.mutateAsync({
          workOrderId,
          lotId: row.lot.lotId,
          qty,
          destination: POP_LOT_RETURN_DESTINATION,
          workerNo,
        });
        doneRef.current.set(row.lot.lotId, {
          itemName: row.lot.itemName,
          lotNo: row.lot.lotNo,
          lotTypeCode: row.lot.lotTypeCode,
          qty,
          uomCode: row.lot.uomCode,
        });
      } catch (cause) {
        setSelected(row.lot.lotId);
        setError(fieldReturnErrorText(cause, words().lotReturn.failed));
        setBusy(false);
        return;
      }
    }
    for (const row of transferRows) {
      if (target === null || doneRef.current.has(row.lot.lotId)) continue;
      const qty = parseReturnQty(row.qtyText) ?? 0;
      try {
        await create.mutateAsync({
          workOrderId,
          lotId: row.lot.lotId,
          qty,
          toWorkOrderId: target.workOrderId,
          workerNo,
        });
        doneRef.current.set(row.lot.lotId, {
          itemName: row.lot.itemName,
          lotNo: row.lot.lotNo,
          lotTypeCode: row.lot.lotTypeCode,
          qty,
          uomCode: row.lot.uomCode,
        });
      } catch (cause) {
        setSelected(row.lot.lotId);
        setError(fieldReturnErrorText(cause, t.failed));
        setBusy(false);
        return;
      }
    }
    // 창고로 반납 — 반납 기록(FIELD_RETURN)을 남기고, 같은 LOT 라벨을 반납 수량으로 찍는다(#2772 · 사용자 결정 2026-12-25).
    for (const row of returnRows) {
      if (returnedRef.current.has(row.lot.lotId)) continue;
      const qty = parseReturnQty(row.qtyText) ?? 0;
      try {
        await fieldReturn.mutateAsync({ workOrderId, lotId: row.lot.lotId, qty, workerNo });
        returnedRef.current.set(row.lot.lotId, { lot: row.lot, qty });
        setRegistered(new Set(returnedRef.current.keys()));
      } catch (cause) {
        // 앞서 등록된 반납은 서버에 남는다 — 그 라벨은 지금 찍어 둔다(이 화면을 떠나도 라벨이 빠지지 않게).
        await printRegistered();
        setSelected(row.lot.lotId);
        setError(fieldReturnErrorText(cause, t.returnFailed));
        setBusy(false);
        return;
      }
    }
    await printRegistered();
    try {
      await settle.mutateAsync({ workOrderId, workerNo });
    } catch {}
    setResult({
      transferred: transferRows.flatMap((row) => {
        const done = doneRef.current.get(row.lot.lotId);
        return done === undefined ? [] : [done];
      }),
      returned: [...returnedRef.current.values()].map(({ lot, qty }) => ({
        lot,
        qty,
        labelFailed: printedRef.current.get(lot.lotId) !== true,
      })),
      lotReturned: lotReturnRows.flatMap((row) => {
        const done = doneRef.current.get(row.lot.lotId);
        return done === undefined ? [] : [{ ...done, place: words().lotReturn.inProcess }];
      }),
    });
    setBusy(false);
  };

  /** 등록됐는데 아직 인쇄를 시도하지 않은 반납 LOT 을 한 번에 찍는다. */
  async function printRegistered(): Promise<void> {
    const toPrint = [...returnedRef.current.values()].flatMap(({ lot, qty }) =>
      printedRef.current.has(lot.lotId) ? [] : [labelLotOf(lot, qty)],
    );
    if (toPrint.length === 0) return;
    const results = await labels.print(toPrint);
    for (const lot of toPrint) {
      const outcome = results.find((each) => each.lotId === lot.lotId)?.outcome;
      printedRef.current.set(lot.lotId, outcome === 'printed');
    }
  }

  const retryLabel = async (item: Returned): Promise<void> => {
    const [outcome] = await labels.print([labelLotOf(item.lot, item.qty)]);
    const printed = outcome?.outcome === 'printed';
    printedRef.current.set(item.lot.lotId, printed);
    setResult((now) =>
      now === null
        ? now
        : {
            ...now,
            returned: now.returned.map((each) =>
              each.lot.lotId === item.lot.lotId ? { ...each, labelFailed: !printed } : each,
            ),
          },
    );
  };

  if (result !== null) {
    return (
      <LeftoverResult
        target={target}
        transferred={result.transferred}
        returned={result.returned}
        isPrinting={labels.isPrinting}
        onRetryLabel={(item) => {
          void retryLabel(item);
        }}
        lotReturned={result.lotReturned}
        onLeave={onLeave}
      />
    );
  }

  const transferSum = sumOf(
    transferRows.map((row) => ({ qtyText: row.qtyText, uomCode: row.lot.uomCode })),
  );
  const actionBar = (
    <PuActionBar
      label={t.title}
      lead={
        <PuButton disabled={busy} onClick={onLeave}>
          {t.later}
        </PuButton>
      }
    >
      <span className="plm-sum">
        <span>
          {t.summaryTransfer(transferRows.length)}
          {transferSum !== null && <b>{transferSum}</b>}
        </span>
        <span className="plm-sum-bar" aria-hidden="true" />
        <span>{t.summaryReturn(returnRows.length)}</span>
        {lotReturnRows.length > 0 && (
          <>
            <span className="plm-sum-bar" aria-hidden="true" />
            <span>{words().lotReturn.summary(lotReturnRows.length)}</span>
          </>
        )}
      </span>
      <PuButton
        variant="primary"
        icon="check"
        disabled={busy || workerNo === null || !isOnline || lots.length === 0}
        onClick={() => {
          void confirm();
        }}
      >
        {busy ? t.confirming : t.confirm}
      </PuButton>
    </PuActionBar>
  );

  const setChoice = (lotId: number, choice: LeftoverChoice): void => {
    if (registered.has(lotId)) return;
    setChoices((all) => ({ ...all, [lotId]: choice }));
    if (choice === 'transfer') setSelected(lotId);
    setError(null);
  };

  const scrapLot = lots.find((lot) => lot.lotId === scrapLotId) ?? null;

  const cancelScrap = async (record: ScrapRecord, lotNo: string): Promise<void> => {
    if (workerNo === null || !isOnline || undoScrap.isPending) return;
    setError(null);
    try {
      await undoScrap.mutateAsync({
        workOrderId,
        adjustmentId: record.adjustmentId,
        workerNo,
      });
      setScraps((all) => all.filter((item) => item.adjustmentId !== record.adjustmentId));
      setTyped((all) => {
        const next = { ...all };
        delete next[record.lotId];
        return next;
      });
      puToast(words().scrap.undone(lotNo));
    } catch (cause) {
      setError(fieldReturnErrorText(cause, words().scrap.undoFailed));
    }
  };

  const whyNoTransfer = (lot: LeftoverLot): string =>
    !hasUntransferredQty(lot)
      ? t.cannotTransfer.transferred
      : lot.transferBlockedReason !== undefined
        ? words().transferBlocked[lot.transferBlockedReason]
        : target === null
          ? t.cannotTransfer.noTarget
          : t.cannotTransfer.notInTarget;

  const pressLotQtyKey = (lotId: number, qtyText: string, key: PuKey): void => {
    if (registered.has(lotId)) return;
    setTyped((all) => ({
      ...all,
      [lotId]: applyKeypadKey(all[lotId] ?? (key === 'back' ? qtyText : ''), key, {
        decimal: true,
      }),
    }));
    setError(null);
  };
  const clearLotQty = (lotId: number): void => {
    if (registered.has(lotId)) return;
    setTyped((all) => ({ ...all, [lotId]: '' }));
  };

  return (
    <>
      <PopWorkerMissingBanner workerNo={workerNo} />
      <PuScreen className="pfr-body plm-screen" band actionBar={actionBar}>
        {flow}
        <div className="pu-cols k2">
          <section className="plm-list" aria-labelledby="plm-lots-title">
            <div className="plm-list-head">
              <h2 id="plm-lots-title">{t.lotsTitle}</h2>
              {lots.length > 0 && <PuCount>{lots.length}</PuCount>}
            </div>
            {!isOnline && (
              <PuNote tone="bad">
                {words().offline} <small>{words().offlineDetail}</small>
              </PuNote>
            )}
            {error !== null && <PuNote tone="bad">{error}</PuNote>}
            {lotsAtOpen === null && !lotsQuery.isError ? (
              <PuNote live>{t.loading}</PuNote>
            ) : lotsAtOpen === null ? (
              <PuNote tone="bad">{fieldReturnErrorText(lotsQuery.error, t.loadFailed)}</PuNote>
            ) : (
              <PuScrollList label={t.lotsTitle} revealKey={current?.lot.lotId ?? null}>
                <ul className="plm-lots" aria-label={t.lotsTitle}>
                  {rows.map((row) => {
                    const isCurrent = current?.lot.lotId === row.lot.lotId;
                    const left = leftQtyOf(row.lot);
                    const isTransfer = row.choice === 'transfer' && !row.spent;
                    const isLotReturn = row.choice === 'lotReturn';
                    const returnChoice: LeftoverChoice = isInProcessProductionLot(row.lot)
                      ? 'lotReturn'
                      : 'return';
                    const typesQty = !row.spent;
                    const locked = registered.has(row.lot.lotId);
                    const lotScraps = scraps.filter((record) => record.lotId === row.lot.lotId);
                    return (
                      <li
                        key={row.lot.lotId}
                        data-scroll-row={row.lot.lotId}
                        className={`plm-card${isCurrent ? ' is-current' : ''}`}
                      >
                        <div className="plm-name">
                          <PopItemName text={row.lot.itemName} />
                          <PopLotNo lotNo={row.lot.lotNo} unit={issuedLotUnitOf(row.lot)} />
                        </div>
                        <div className="plm-left">
                          <span>{t.left}</span>
                          <b>
                            {qtyFormat.format(left)} <small>{row.lot.uomCode}</small>
                          </b>
                        </div>
                        <div
                          className="plm-choice"
                          role="radiogroup"
                          aria-label={t.actionLabel(row.lot.lotNo)}
                        >
                          <button
                            type="button"
                            role="radio"
                            aria-checked={isTransfer}
                            className={isTransfer ? 'is-on' : undefined}
                            disabled={busy || locked || row.spent || !row.canTransfer}
                            onClick={() => {
                              setChoice(row.lot.lotId, 'transfer');
                            }}
                          >
                            {t.actions.transfer}
                            <small>
                              {row.canTransfer ? t.actions.transferTo : whyNoTransfer(row.lot)}
                            </small>
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={!isTransfer && !row.spent}
                            className={isTransfer || row.spent ? undefined : 'is-on'}
                            disabled={busy || locked || row.spent}
                            onClick={() => {
                              setChoice(row.lot.lotId, returnChoice);
                            }}
                          >
                            {returnChoice === 'lotReturn'
                              ? words().lotReturn.action
                              : t.actions.return}
                            <small>
                              {returnChoice === 'lotReturn'
                                ? words().lotReturn.toInProcess
                                : t.actions.returnTo}
                            </small>
                          </button>
                        </div>
                        <div className="plm-qty">
                          <span>
                            {row.spent
                              ? words().scrap.recorded
                              : isLotReturn
                                ? words().lotReturn.qtyLabel
                                : isTransfer
                                  ? t.qty
                                  : t.returnQty}
                          </span>
                          {typesQty ? (
                            <span className="plm-cell">
                              <PuInput
                                value={row.qtyText}
                                aria-label={
                                  isLotReturn
                                    ? words().lotReturn.qtyOf(row.lot.itemName)
                                    : isTransfer
                                      ? t.qtyOf(row.lot.itemName)
                                      : t.returnQtyOf(row.lot.itemName)
                                }
                                numeric
                                target={isCurrent}
                                need={row.qtyText === ''}
                                {...puPadInputProps({
                                  onKey: (key) => {
                                    pressLotQtyKey(row.lot.lotId, row.qtyText, key);
                                  },
                                  onClearAll: () => {
                                    clearLotQty(row.lot.lotId);
                                  },
                                })}
                                disabled={busy || locked}
                                onFocus={() => {
                                  setSelected(row.lot.lotId);
                                }}
                                onClick={() => {
                                  setSelected(row.lot.lotId);
                                }}
                              />
                              <span className="pu-unit">{row.lot.uomCode}</span>
                            </span>
                          ) : (
                            <span className="plm-whole">{row.spent ? t.noneLeft : t.wholeLot}</span>
                          )}
                        </div>
                        {returnChoice === 'lotReturn' ? (
                          <span aria-hidden="true" />
                        ) : (
                          <button
                            type="button"
                            className="plm-scrap-open"
                            aria-label={words().scrap.openOf(row.lot.lotNo)}
                            disabled={busy || locked || row.spent || workerNo === null || !isOnline}
                            onClick={() => {
                              setScrapLotId(row.lot.lotId);
                              setError(null);
                            }}
                          >
                            {words().scrap.open}
                          </button>
                        )}
                        {lotScraps.map((record) => (
                          <div key={record.adjustmentId} className="plm-scrapped">
                            <span className="plm-scrapped-tag">{words().scrap.recorded}</span>
                            <b>{withUnit(record.qty, row.lot.uomCode)}</b>
                            <span>{reasonNameOf(record, scrapReasons.data)}</span>
                            <PuButton
                              size="sm"
                              className="plm-scrapped-undo"
                              aria-label={words().scrap.undoOf(row.lot.lotNo)}
                              disabled={
                                busy || undoScrap.isPending || workerNo === null || !isOnline
                              }
                              onClick={() => {
                                void cancelScrap(record, row.lot.lotNo);
                              }}
                            >
                              {words().scrap.undo}
                            </PuButton>
                          </div>
                        ))}
                      </li>
                    );
                  })}
                </ul>
              </PuScrollList>
            )}
          </section>
          <PuSection
            title={current?.choice === 'lotReturn' ? words().lotReturn.qtyLabel : t.qty}
            meta={uomCode === '' ? undefined : t.unit(uomCode)}
            disabled={current === null}
          >
            <div
              onMouseDown={(event) => {
                event.preventDefault();
              }}
            >
              <PuKeypad
                targetLabel={
                  current === null
                    ? null
                    : (shortLotNoOf(current.lot.lotNo) ??
                      `${current.lot.itemName} ${lotTailOf(current.lot.lotNo)}`)
                }
                decimal
                disabled={busy}
                onKey={(key) => {
                  if (current !== null) pressLotQtyKey(current.lot.lotId, current.qtyText, key);
                }}
                onClearAll={() => {
                  if (current !== null) clearLotQty(current.lot.lotId);
                }}
              />
            </div>
          </PuSection>
        </div>
      </PuScreen>
      {scrapLot !== null && (
        <ScrapDialog
          workOrderId={workOrderId}
          workerNo={workerNo}
          canSubmit={isOnline}
          lot={scrapLot}
          leftQty={leftQtyOf(scrapLot)}
          onClose={() => {
            setScrapLotId(null);
          }}
          onDone={(record) => {
            setScraps((all) => [...all, record]);
            setTyped((all) => {
              const next = { ...all };
              delete next[record.lotId];
              return next;
            });
            setScrapLotId(null);
            puToast(words().scrap.done(scrapLot.lotNo, withUnit(record.qty, scrapLot.uomCode)));
          }}
        />
      )}
      {pickerOpen && (
        <PuDialog
          title={t.pickTarget}
          closeInHead
          onClose={() => {
            setPickerOpen(false);
          }}
        >
          <PuScrollList
            label={t.pickTarget}
            className="pfr-pick"
            revealKey={target?.workOrderId ?? null}
          >
            <ul className="pu-list pfr-list" aria-label={t.pickTarget}>
              {union.map((item) => (
                <li key={item.workOrderId} data-scroll-row={item.workOrderId}>
                  <TargetRow
                    item={item}
                    uomCode={uomCode}
                    selected={item.workOrderId === target?.workOrderId}
                    disabled={false}
                    onPick={() => {
                      setPickedTarget(item.workOrderId);
                      setPickerOpen(false);
                      setError(null);
                    }}
                  />
                </li>
              ))}
            </ul>
          </PuScrollList>
        </PuDialog>
      )}
    </>
  );
};

const sumOf = (rows: readonly { qtyText: string; uomCode: string }[]): string | null => {
  if (rows.length === 0) return null;
  const uom = rows[0]?.uomCode ?? '';
  let total = 0;
  for (const row of rows) {
    const qty = parseReturnQty(row.qtyText);
    if (qty === null || row.uomCode !== uom) return null;
    total += qty;
  }
  return withUnit(Number(total.toFixed(6)), uom);
};

const ResultRow = ({
  itemName,
  lot,
  qty,
  children,
}: {
  itemName: string;
  lot: { lotNo: string; lotTypeCode?: string };
  qty: string;
  children?: ReactNode;
}) => (
  <li className="plm-result-row">
    <span className="plm-name">
      <PopItemName text={itemName} />
      <PopLotNo lotNo={lot.lotNo} unit={issuedLotUnitOf(lot)} />
    </span>
    <b className="plm-result-qty">{qty}</b>
    {children}
  </li>
);

const labelLotOf = (lot: LeftoverLot, qty: number): ReturnLabelLot => ({
  lotId: lot.lotId,
  lotNo: lot.lotNo,
  itemCode: lot.itemCode,
  itemName: lot.itemName,
  qty,
});

const LeftoverResult = ({
  target,
  transferred,
  returned,
  lotReturned,
  isPrinting,
  onRetryLabel,
  onLeave,
}: {
  target: TransferTarget | null;
  transferred: readonly Done[];
  returned: readonly Returned[];
  lotReturned: readonly LotReturned[];
  isPrinting: boolean;
  onRetryLabel: (item: Returned) => void;
  onLeave: () => void;
}) => {
  const lb = words().label;
  const t = words().leftover;
  const start = target === null ? null : formatPlantDateTime(target.plannedStartAt);
  const actionBar = (
    <PuActionBar label={t.resultTitle}>
      <PuButton variant="primary" icon="list" onClick={onLeave}>
        {t.toList}
      </PuButton>
    </PuActionBar>
  );

  return (
    <PuScreen className="pfr-body plm-screen" actionBar={actionBar}>
      <div className={`pu-cols ${lotReturned.length > 0 ? 'c3' : 'c2'}`}>
        <PuSection
          title={t.transferredTitle}
          meta={<PuCount>{transferred.length}</PuCount>}
          labelId="plm-done-title"
          bodyClassName="plm-result-body"
        >
          {transferred.length === 0 || target === null ? (
            <PuEmpty icon="arrow" title={t.noneTransferred} />
          ) : (
            <>
              <div className="plm-result-to">
                <span>{t.receivedBy}</span>
                <b>{target.workOrderNo}</b>
                {start !== null && <span>{words().transfer.plannedStart(start)}</span>}
              </div>
              <ul className="plm-result-list" aria-labelledby="plm-done-title">
                {transferred.map((done) => (
                  <ResultRow
                    key={done.lotNo}
                    itemName={done.itemName}
                    lot={done}
                    qty={withUnit(done.qty, done.uomCode)}
                  />
                ))}
              </ul>
            </>
          )}
        </PuSection>
        <PuSection
          title={t.returnList}
          meta={<PuCount>{returned.length}</PuCount>}
          labelId="plm-return-title"
          bodyClassName="plm-result-body"
        >
          {returned.length === 0 ? (
            <PuEmpty icon="store" title={t.noneReturned} />
          ) : (
            <>
              <div className="plm-result-to">
                <span>{t.returnPlace}</span>
                <b>{t.returnPlaceName}</b>
              </div>
              <ul className="plm-result-list" aria-labelledby="plm-return-title">
                {returned.map((item) => (
                  <ResultRow
                    key={item.lot.lotId}
                    itemName={item.lot.itemName}
                    lot={item.lot}
                    qty={withUnit(item.qty, item.lot.uomCode)}
                  >
                    {item.labelFailed ? (
                      <PuButton
                        size="sm"
                        icon="print"
                        aria-label={lb.retryOf(item.lot.lotNo)}
                        disabled={isPrinting}
                        onClick={() => {
                          onRetryLabel(item);
                        }}
                      >
                        {lb.retry}
                      </PuButton>
                    ) : (
                      <PuChip tone="ok">{lb.resultPrinted}</PuChip>
                    )}
                  </ResultRow>
                ))}
              </ul>
            </>
          )}
        </PuSection>
        {lotReturned.length > 0 && (
          <PuSection
            title={words().lotReturn.resultTitle}
            meta={<PuCount>{lotReturned.length}</PuCount>}
            labelId="plm-lot-return-title"
            bodyClassName="plm-result-body"
          >
            <div className="plm-result-to">
              <span>{words().lotReturn.resultPlace}</span>
              <b>{[...new Set(lotReturned.map((done) => done.place))].join(', ')}</b>
            </div>
            <ul className="plm-result-list" aria-labelledby="plm-lot-return-title">
              {lotReturned.map((done) => (
                <ResultRow
                  key={done.lotNo}
                  itemName={done.itemName}
                  lot={done}
                  qty={withUnit(done.qty, done.uomCode)}
                />
              ))}
            </ul>
          </PuSection>
        )}
      </div>
    </PuScreen>
  );
};
