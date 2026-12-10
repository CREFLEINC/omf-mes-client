import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { localName } from '../../patterns/master-name';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { usePopIdentity } from '../../patterns/pop-identity';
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
  PuSection,
  applyKeypadKey,
  puToast,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import {
  defaultTargetIdOf,
  leftoverLotsOf,
  leftoverProblemOf,
  leftoverQtyTextOf,
  lotTailOf,
  targetsUnionOf,
  transferableLot,
  type LeftoverChoice,
  type LeftoverLot,
} from './leftover';
import { canTransfer, parseReturnQty, type TransferTarget } from './lines';
import { useTransferCreate, useTransferPlanSettle } from './mutations';
import { useFieldReturnLots, useFieldReturnWorkOrder, useTransferTargetsOfLots } from './queries';
import { fieldReturnErrorText } from './screen';
import { TARGET_STATUS, TargetRow } from './transfer';
import './uniform.css';

/* 부를 때 읽는다 — 단말 언어를 모듈이 실릴 때 붙잡지 않는다. */
const words = () => messages.fieldReturn;
const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const withUnit = (qty: number, uom: string): string =>
  uom === '' ? qtyFormat.format(qty) : `${qtyFormat.format(qty)} ${uom}`;

const NO_LOTS: readonly LeftoverLot[] = [];

interface Done {
  itemName: string;
  lotNo: string;
  qty: number;
  uomCode: string;
}

/**
 * 작업지시 마감 뒤 「남은 자재」 단계(생산 작업 P-02-04 의 ④ · 사용자 결정 2026-12-10 · 서버 회신 msg_8e62904ef01a).
 *
 * ```
 * ┌ 흐름 띠: [마감한 작업지시] → [받을 작업지시 · 계획 시작 · 상태 · 소요][바꾸기] ──────────────┐
 * │ 남은 자재 LOT n                                           │ 이관 수량        단위 KG │
 * │ ┌ 품목 · 자재 LOT(끝 번호 굵게) │ 남은 양 │ [이관][반납] │ 이관 수량 ┐ │ 품목 · 끝 번호 [전체 삭제] │
 * │ └──────────────────────────────────────────────┘ │ [키패드]                 │
 * └ 작업 줄: [나중에]                     이관 n LOT · 합 │ 반납 n LOT  [확인] ┘
 * ```
 *
 * A안(시안 CnBfdPYBC7QYMP8vY91SGX · 사용자 선택 2026-12-11): LOT 마다 카드 한 장, 이관 · 반납은 어디로 가는지 적힌
 * 큰 단추, 이관할 수 없으면 이관 단추에 까닭을 적고 끈다. 마감 안내 문장은 두지 않는다.
 *
 * ⭐ 이관만 등록한다(소모 조정 TRANSFER). 반납은 기록하지 않고 결과 화면의 「창고로 반납할 LOT」으로만 알린다 — 창고가
 *    반납 입고(수량 빈칸)로 받는다(사용자 결정 ③).
 * ⭐ [확인]의 끝에 이관 예정을 닫는다(`transfer-plans:settle`). 닫지 못해도 받는 W/O 작업 시작 때 서버가 닫으므로 막지 않는다.
 * ⭐ 남은 자재가 없으면 이 단계를 건너뛰고 작업지시 목록으로 간다.
 * ⛔ 오프라인 대기열은 없다 — [나중에]를 누르면 정산 전까지 반납 처리 탭에서 이관할 수 있다.
 */
export const LeftoverMaterialStep = ({
  workOrderId,
  onLeave,
}: {
  workOrderId: number;
  /** 작업지시 목록으로 — [나중에] · 결과의 [작업지시 목록] · 남은 자재가 없을 때. */
  onLeave: () => void;
}) => {
  const t = words().leftover;
  const { workerNo } = usePopIdentity();
  const isOnline = usePopOnline();
  const workOrder = useFieldReturnWorkOrder(workOrderId);
  const lotsQuery = useFieldReturnLots(workOrderId, true);
  /*
   * ⭐ 줄은 단계를 연 때의 LOT 으로 붙든다. 이관을 등록하면 반납 처리 캐시가 다시 읽히고 그 LOT 의 남는 양이 0 이
   *    되는데(실데이터 W/O 568), 그 답으로 줄을 다시 짜면 「남은 자재 없음」으로 보고 결과 화면 대신 목록으로 나갔다.
   */
  const [lotsAtOpen, setLotsAtOpen] = useState<readonly LeftoverLot[] | null>(null);
  useEffect(() => {
    if (lotsAtOpen === null && lotsQuery.data !== undefined)
      setLotsAtOpen(leftoverLotsOf(lotsQuery.data));
  }, [lotsAtOpen, lotsQuery.data]);
  const lots = lotsAtOpen ?? NO_LOTS;
  const targetQueries = useTransferTargetsOfLots(
    workOrderId,
    lots.map((lot) => lot.lotId),
  );
  const create = useTransferCreate();
  const settle = useTransferPlanSettle();

  const [pickedTarget, setPickedTarget] = useState<number | null>(null);
  const [choices, setChoices] = useState<Readonly<Record<number, LeftoverChoice>>>({});
  const [typed, setTyped] = useState<Readonly<Record<number, string>>>({});
  const [selected, setSelected] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 이번에 이관한 LOT — 중간에 거절되면 다시 [확인]할 때 건너뛴다(같은 LOT 을 두 번 보내지 않는다). */
  const doneRef = useRef<Map<number, Done>>(new Map());
  const [result, setResult] = useState<{ transferred: Done[]; returned: LeftoverLot[] } | null>(
    null,
  );

  /* 남은 자재가 없으면 이 단계를 건너뛴다. */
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
    const choice: LeftoverChoice = canTransfer ? (choices[lot.lotId] ?? 'transfer') : 'return';
    const qtyText =
      typed[lot.lotId] ?? leftoverQtyTextOf(lot, lots, targetsByLot.get(lot.lotId)?.surplusQty);
    return { lot, canTransfer, choice, qtyText };
  });
  const transferRows = rows.filter((row) => row.choice === 'transfer');
  const returnRows = rows.filter((row) => row.choice === 'return');
  const current = transferRows.find((row) => row.lot.lotId === selected) ?? transferRows[0] ?? null;
  const problem = leftoverProblemOf(rows);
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
      setError(
        problem.kind === 'empty'
          ? t.needQty(problem.lotNo)
          : words().transfer.over(qtyFormat.format(problem.remainingQty)),
      );
      return;
    }
    setBusy(true);
    setError(null);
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
    try {
      await settle.mutateAsync({ workOrderId, workerNo });
    } catch {
      /* 닫지 못해도 받는 W/O 작업 시작 · 이 W/O 정산 때 서버가 닫는다(서버 #1372 안전망) — 막지 않는다. */
    }
    setResult({
      transferred: transferRows.flatMap((row) => {
        const done = doneRef.current.get(row.lot.lotId);
        return done === undefined ? [] : [done];
      }),
      returned: returnRows.map((row) => row.lot),
    });
    setBusy(false);
  };

  if (result !== null) {
    return (
      <LeftoverResult
        target={target}
        transferred={result.transferred}
        returned={result.returned}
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
    setChoices((all) => ({ ...all, [lotId]: choice }));
    if (choice === 'transfer') setSelected(lotId);
    setError(null);
  };

  /** 이관 단추가 꺼진 까닭 — 받을 W/O 가 없다 · 받을 W/O 의 BOM 에 없다 · 이미 이관한 LOT. */
  const whyNoTransfer = (lot: LeftoverLot): string =>
    !canTransfer(lot)
      ? t.cannotTransfer.transferred
      : target === null
        ? t.cannotTransfer.noTarget
        : t.cannotTransfer.notInTarget;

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
              <ul className="plm-lots" aria-label={t.lotsTitle}>
                {rows.map((row) => {
                  const isCurrent = current?.lot.lotId === row.lot.lotId;
                  const left = row.lot.leftoverQty ?? row.lot.remainingQty;
                  const tail = lotTailOf(row.lot.lotNo);
                  const isTransfer = row.choice === 'transfer';
                  return (
                    <li key={row.lot.lotId} className={`plm-card${isCurrent ? ' is-current' : ''}`}>
                      <div className="plm-name">
                        <b>{row.lot.itemName}</b>
                        <span className="plm-lot" title={row.lot.lotNo}>
                          <span className="plm-lot-head">
                            {row.lot.lotNo.slice(0, -tail.length)}
                          </span>
                          <span className="plm-lot-end">{tail}</span>
                        </span>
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
                          disabled={busy || !row.canTransfer}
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
                          aria-checked={!isTransfer}
                          className={isTransfer ? undefined : 'is-on'}
                          disabled={busy}
                          onClick={() => {
                            setChoice(row.lot.lotId, 'return');
                          }}
                        >
                          {t.actions.return}
                          <small>{t.actions.returnTo}</small>
                        </button>
                      </div>
                      <div className="plm-qty">
                        <span>{isTransfer ? t.qty : t.returnQty}</span>
                        {isTransfer ? (
                          <span className="plm-cell">
                            <PuInput
                              value={row.qtyText}
                              aria-label={t.qtyOf(row.lot.itemName)}
                              numeric
                              target={isCurrent}
                              need={row.qtyText === ''}
                              inputMode="none"
                              readOnly
                              disabled={busy}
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
                          <span className="plm-whole">{t.wholeLot}</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <PuSection
            title={t.qty}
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
                    : `${current.lot.itemName} ${lotTailOf(current.lot.lotNo)}`
                }
                decimal
                disabled={busy}
                onKey={(key) => {
                  if (current === null) return;
                  const lotId = current.lot.lotId;
                  /* 처음 값이 보이는 채로 숫자를 누르면 그 값을 지우고 새로 적는다(이관 단계와 같다). */
                  setTyped((all) => ({
                    ...all,
                    [lotId]: applyKeypadKey(
                      all[lotId] ?? (key === 'back' ? current.qtyText : ''),
                      key,
                      { decimal: true },
                    ),
                  }));
                  setError(null);
                }}
                onClearAll={() => {
                  if (current === null) return;
                  const lotId = current.lot.lotId;
                  setTyped((all) => ({ ...all, [lotId]: '' }));
                }}
              />
            </div>
          </PuSection>
        </div>
      </PuScreen>
      {pickerOpen && (
        <PuDialog
          title={t.pickTarget}
          closeInHead
          onClose={() => {
            setPickerOpen(false);
          }}
        >
          <ul className="pu-list pfr-list" aria-label={t.pickTarget}>
            {union.map((item) => (
              <li key={item.workOrderId}>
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
        </PuDialog>
      )}
    </>
  );
};

/** 이관 수량 합 — 단위가 모두 같고 칸이 모두 숫자일 때만(「7.934 KG」). */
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

/** 결과 한 줄 — 품목 · 자재 LOT(끝 번호 굵게) · 수량. */
const ResultRow = ({ itemName, lotNo, qty }: { itemName: string; lotNo: string; qty: string }) => {
  const tail = lotTailOf(lotNo);
  return (
    <li className="plm-result-row">
      <span className="plm-name">
        <b>{itemName}</b>
        <span className="plm-lot">
          <span className="plm-lot-head">{lotNo.slice(0, -tail.length)}</span>
          <span className="plm-lot-end">{tail}</span>
        </span>
      </span>
      <b className="plm-result-qty">{qty}</b>
    </li>
  );
};

/** [확인] 뒤 — 「이관함」 | 「창고로 가져갈 LOT」 두 칸(A안 · 사용자 선택 2026-12-11). 안내 문장은 두지 않는다. */
const LeftoverResult = ({
  target,
  transferred,
  returned,
  onLeave,
}: {
  target: TransferTarget | null;
  transferred: readonly Done[];
  returned: readonly LeftoverLot[];
  onLeave: () => void;
}) => {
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
      <div className="pu-cols c2">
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
                    lotNo={done.lotNo}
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
                {returned.map((lot) => (
                  <ResultRow
                    key={lot.lotId}
                    itemName={lot.itemName}
                    lotNo={lot.lotNo}
                    qty={withUnit(lot.leftoverQty ?? lot.remainingQty, lot.uomCode)}
                  />
                ))}
              </ul>
            </>
          )}
        </PuSection>
      </div>
    </PuScreen>
  );
};
