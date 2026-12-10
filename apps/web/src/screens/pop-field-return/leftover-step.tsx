import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { localName } from '../../patterns/master-name';
import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopOnline } from '../../patterns/pop-online';
import {
  PuActionBar,
  PuBand,
  PuButton,
  PuDialog,
  PuField,
  PuInput,
  PuKeypad,
  PuNote,
  PuScreen,
  PuSection,
  PuSeg,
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
import { parseReturnQty, workOrderStateOf } from './lines';
import { useTransferCreate, useTransferPlanSettle } from './mutations';
import { useFieldReturnLots, useFieldReturnWorkOrder, useTransferTargetsOfLots } from './queries';
import { fieldReturnErrorText } from './screen';
import { TargetRow } from './transfer';
import './uniform.css';

/* 부를 때 읽는다 — 단말 언어를 모듈이 실릴 때 붙잡지 않는다. */
const words = () => messages.fieldReturn;
const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const withUnit = (qty: number, uom: string): string =>
  uom === '' ? qtyFormat.format(qty) : `${qtyFormat.format(qty)} ${uom}`;

const NO_LOTS: readonly LeftoverLot[] = [];

interface Done {
  lotNo: string;
  qty: number;
  uomCode: string;
}

/**
 * 작업지시 마감 뒤 「남은 자재」 단계(생산 작업 P-02-04 의 ④ · 사용자 결정 2026-12-10 · 서버 회신 msg_8e62904ef01a).
 *
 * ```
 * ┌ W/O 띠: 번호 · 공정 · 품목 · 상태(마감 정산 전) ─────────────────────────┐
 * │ 남은 자재                            LOT n개 │ 입력           단위 KG │
 * │ ✓ 작업지시를 마감했습니다 …                   │ 품목 이관 수량 [전체 삭제] │
 * │ 이관 받을 작업지시 [W/O · 상태 · 계획 시작][바꾸기] │ [키패드]               │
 * │ 품목 · 자재 LOT · 남은 양 · [이관|반납] · [수량] │                       │
 * └ 작업 줄: [나중에]                         이관 n  반납 n  [확인] ┘
 * ```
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

  const state = workOrder.data === undefined ? 'notFinalized' : workOrderStateOf(workOrder.data);
  const band = (
    <PuBand
      label={words().band.workOrder}
      title={words().band.workOrder}
      no={workOrderNo}
      items={[
        {
          label: words().band.process,
          value: localName(workOrder.data?.processName, workOrder.data?.processNameVi) ?? '',
        },
        { label: words().band.item, value: workOrder.data?.itemCode ?? '' },
        { label: words().band.status, value: words().states[state] },
      ]}
    />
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
        doneRef.current.set(row.lot.lotId, { lotNo: row.lot.lotNo, qty, uomCode: row.lot.uomCode });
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
        band={band}
        targetNo={target?.workOrderNo ?? ''}
        transferred={result.transferred}
        returned={result.returned}
        onLeave={onLeave}
      />
    );
  }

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
        <span>{t.summaryTransfer(transferRows.length)}</span>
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

  return (
    <>
      <PopWorkerMissingBanner workerNo={workerNo} />
      <PuScreen className="pfr-body plm-screen" band actionBar={actionBar}>
        {band}
        <div className="pu-cols k2">
          <PuSection
            title={t.title}
            meta={lots.length > 0 ? t.lotCount(lots.length) : undefined}
            className="pfr-work"
            bodyClassName="pfr-work-body"
          >
            <PuNote tone="ok">{t.closed}</PuNote>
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
              <>
                <PuField label={t.target}>
                  <div className="pu-row">
                    {target !== null ? (
                      <TargetRow
                        item={target}
                        uomCode={uomCode}
                        selected
                        disabled={busy}
                        onPick={() => {
                          setPickerOpen(true);
                        }}
                      />
                    ) : (
                      <span className="plm-no-target">
                        {targetsLoaded ? t.noTarget : words().transfer.loading}
                      </span>
                    )}
                    <PuButton
                      disabled={busy || union.length === 0}
                      onClick={() => {
                        setPickerOpen(true);
                      }}
                    >
                      {t.changeTarget}
                    </PuButton>
                  </div>
                </PuField>
                <div className="pu-table-wrap">
                  <table className="pu-table plm-table">
                    <colgroup>
                      <col className="c-item" />
                      <col className="c-lot" />
                      <col className="c-qty" />
                      <col className="c-act" />
                      <col className="c-move" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">{t.columns.item}</th>
                        <th scope="col">{t.columns.lot}</th>
                        <th scope="col" className="num">
                          {t.columns.left}
                        </th>
                        <th scope="col" className="mid">
                          {t.columns.action}
                        </th>
                        <th scope="col" className="num">
                          {t.columns.qty}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => {
                        const isCurrent = current?.lot.lotId === row.lot.lotId;
                        const left = row.lot.leftoverQty ?? row.lot.remainingQty;
                        return (
                          <tr key={row.lot.lotId} className={isCurrent ? 'is-selected' : undefined}>
                            <td>{row.lot.itemName}</td>
                            <td title={row.lot.lotNo}>
                              <span className="plm-lot plm-lot-full">{row.lot.lotNo}</span>
                              <span className="plm-lot plm-lot-end">
                                {lotTailOf(row.lot.lotNo)}
                              </span>
                            </td>
                            <td className="num">{withUnit(left, row.lot.uomCode)}</td>
                            <td className="mid act">
                              <PuSeg<LeftoverChoice>
                                label={t.actionLabel(row.lot.lotNo)}
                                value={row.choice}
                                options={[
                                  {
                                    value: 'transfer',
                                    label: t.actions.transfer,
                                    disabled: busy || !row.canTransfer,
                                  },
                                  { value: 'return', label: t.actions.return, disabled: busy },
                                ]}
                                onChange={(choice) => {
                                  setChoice(row.lot.lotId, choice);
                                }}
                              />
                            </td>
                            <td className="num move">
                              {row.choice === 'transfer' ? (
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
                                <span className="plm-off">{t.toWarehouse}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </PuSection>
          <PuSection
            title={t.inputTitle}
            meta={uomCode === '' ? undefined : t.unit(uomCode)}
            disabled={current === null}
          >
            <div
              onMouseDown={(event) => {
                event.preventDefault();
              }}
            >
              <PuKeypad
                targetLabel={current === null ? null : t.qtyOf(current.lot.itemName)}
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

/** [확인] 뒤 — 이관 내역과 창고로 반납할 LOT. */
const LeftoverResult = ({
  band,
  targetNo,
  transferred,
  returned,
  onLeave,
}: {
  band: ReactNode;
  targetNo: string;
  transferred: readonly Done[];
  returned: readonly LeftoverLot[];
  onLeave: () => void;
}) => {
  const t = words().leftover;
  const tt = words().transfer;
  const actionBar = (
    <PuActionBar label={t.resultTitle}>
      <PuButton variant="primary" icon="list" onClick={onLeave}>
        {t.toList}
      </PuButton>
    </PuActionBar>
  );

  return (
    <PuScreen className="pfr-body plm-screen" band actionBar={actionBar}>
      {band}
      <div className="pu-cols">
        <PuSection title={t.resultTitle} className="pfr-work" bodyClassName="pfr-work-body">
          <PuNote tone={transferred.length > 0 ? 'ok' : 'info'}>
            {transferred.length > 0 ? t.resultDone(targetNo, transferred.length) : t.resultNone}
          </PuNote>
          {transferred.length > 0 && (
            <>
              <div className="plm-sec">
                <div className="pfr-lots-head">{t.transferList}</div>
                <span>{t.cases(transferred.length)}</span>
              </div>
              <ul className="pfr-mine-list">
                {transferred.map((done) => (
                  <li key={done.lotNo}>
                    <span className="pfr-transfer-line">
                      <span className="pu-chip info">{tt.sent}</span>
                      <span className="pfr-transfer-lot">{done.lotNo}</span>
                      <span className="pfr-returnable">{withUnit(done.qty, done.uomCode)}</span>
                      <span className="pfr-transfer-wo">{tt.toWorkOrder(targetNo)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {returned.length > 0 && (
            <>
              <div className="plm-sec">
                <div className="pfr-lots-head">{t.returnList}</div>
                <span>{t.lots(returned.length)}</span>
              </div>
              <div className="pu-table-wrap">
                <table className="pu-table plm-table plm-return-table">
                  <thead>
                    <tr>
                      <th scope="col">{t.columns.item}</th>
                      <th scope="col">{t.columns.lot}</th>
                      <th scope="col" className="num">
                        {t.columns.left}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {returned.map((lot) => (
                      <tr key={lot.lotId}>
                        <td>{lot.itemName}</td>
                        <td>
                          <span className="plm-lot">{lot.lotNo}</span>
                        </td>
                        <td className="num">
                          {withUnit(lot.leftoverQty ?? lot.remainingQty, lot.uomCode)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </PuSection>
      </div>
    </PuScreen>
  );
};
