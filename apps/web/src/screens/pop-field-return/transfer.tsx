import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { usePopOnline } from '../../patterns/pop-online';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuField,
  PuInput,
  PuKeypad,
  PuKv,
  PuNote,
  PuScreen,
  PuSection,
  applyKeypadKey,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import {
  defaultTransferQtyText,
  parseReturnQty,
  returnQtyProblemOf,
  type IssuedLotRow,
  type TransferTarget,
} from './lines';
import { useTransferCreate } from './mutations';
import { useTransferTargets } from './queries';

/* 부를 때 읽는다 — 단말 언어를 모듈이 실릴 때 붙잡지 않는다. */
const words = () => messages.fieldReturn;
const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const withUnit = (qty: number, uom: string | undefined): string =>
  uom === undefined || uom === '' ? qtyFormat.format(qty) : `${qtyFormat.format(qty)} ${uom}`;

/** 받는 W/O 상태 — 작업지시 목록과 같은 낱말 · 색(진행 파랑 · 중단 노랑 · 미착수 회색). */
export const TARGET_STATUS: Readonly<
  Record<string, { key: 'released' | 'inProgress' | 'suspended'; tone: PuChipTone }>
> = {
  RELEASED: { key: 'released', tone: 'idle' },
  IN_PROGRESS: { key: 'inProgress', tone: 'info' },
  SUSPENDED: { key: 'suspended', tone: 'warn' },
};

export interface Transferred {
  adjustmentId: number;
  lotNo: string;
  qty: number;
  uomCode: string;
  workOrderNo: string;
}

/**
 * ③ 다음 작업지시로 이관(서버 #1325 · #1326 · 사용자 결정 2026-12-10) — ② 에서 고른 LOT 을 받을 작업지시와 수량.
 *
 * ```
 * ┌ W/O 띠 ───────────────────────────────────────────────────────────┐
 * │ 이관 받을 작업지시                    │ 이관 수량 *                    │
 * │  이관할 자재 LOT · 품목 · 남은 양       │ [ 2.184 ] KG  남은 양 8 KG     │
 * │  W/O · 상태 · 계획 시작 · 소요        │ [키패드]                       │
 * └ 작업 줄: [LOT 다시 선택]                                [이관] ┘
 * ```
 *
 * ⭐ 수량 칸의 처음 값은 서버가 준 「계산상 남는 양」(`surplusQty`)이다 — 상한은 그 LOT 의 남은 양이고, 막는 것은 서버다.
 * ⭐ 받는 작업지시가 하나뿐이면 골라 둔다. 여럿이면 작업자가 고른다(계획 시작이 이른 순).
 * ⛔ 재고는 움직이지 않는다 — 두 작업지시의 소모 계산만 바뀐다.
 */
export const TransferTo = ({
  workOrderId,
  lot,
  band,
  onBack,
  onDone,
  errorText,
}: {
  workOrderId: number;
  lot: IssuedLotRow;
  band: React.ReactNode;
  onBack: () => void;
  onDone: (record: Transferred) => void;
  /** 거절 문구 — 반납 처리와 같은 규칙(서버 문구 그대로). */
  errorText: (cause: unknown, fallback: string) => string;
}) => {
  const t = words();
  const tt = t.transfer;
  const { workerNo } = usePopIdentity();
  const isOnline = usePopOnline();
  const targets = useTransferTargets(workOrderId, lot.lotId);
  const create = useTransferCreate();

  const [picked, setPicked] = useState<number | null>(null);
  /* `null` — 아직 손대지 않음(서버가 준 처음 값을 보인다). 한 번이라도 누르면 그 글이 값이다. */
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const items = targets.data?.items ?? [];
  const only = items.length === 1 ? (items[0]?.workOrderId ?? null) : null;
  const target = items.find((item) => item.workOrderId === (picked ?? only)) ?? null;
  const qtyText =
    typed ??
    (targets.data === undefined
      ? ''
      : defaultTransferQtyText(targets.data.surplusQty, lot.remainingQty));
  const problem = returnQtyProblemOf(qtyText, lot.remainingQty);
  const canSubmit =
    target !== null && problem === null && workerNo !== null && isOnline && !create.isPending;

  const submit = (): void => {
    const qty = parseReturnQty(qtyText);
    if (target === null || qty === null || workerNo === null || !canSubmit) return;
    create.mutate(
      { workOrderId, lotId: lot.lotId, qty, toWorkOrderId: target.workOrderId, workerNo },
      {
        onSuccess: (record) => {
          onDone({
            adjustmentId: record.adjustmentId,
            lotNo: lot.lotNo,
            qty,
            uomCode: lot.uomCode,
            workOrderNo: target.workOrderNo,
          });
        },
        onError: (cause) => {
          setError(errorText(cause, tt.failed));
        },
      },
    );
  };

  const actionBar = (
    <PuActionBar
      label={tt.title}
      lead={
        <PuButton icon="swap" disabled={create.isPending} onClick={onBack}>
          {tt.back}
        </PuButton>
      }
    >
      <PuButton variant="primary" icon="check" disabled={!canSubmit} onClick={submit}>
        {create.isPending ? tt.submitting : tt.submit}
      </PuButton>
    </PuActionBar>
  );

  return (
    <>
      <PopWorkerMissingBanner workerNo={workerNo} />
      <PuScreen className="pfr-body" band actionBar={actionBar}>
        {band}
        <PuCols variant="k2">
          <PuSection title={tt.title} className="pfr-work" bodyClassName="pfr-work-body">
            <PuKv
              items={[
                { label: tt.lotLabel, value: lot.lotNo },
                { label: tt.lotItem, value: `${lot.itemCode} ${lot.itemName}` },
                { label: tt.remaining, value: withUnit(lot.remainingQty, lot.uomCode) },
              ]}
            />
            {!isOnline && (
              <PuNote tone="bad">
                {t.offline} <small>{t.offlineDetail}</small>
              </PuNote>
            )}
            {error !== null && <PuNote tone="bad">{error}</PuNote>}
            {targets.isPending ? (
              <PuNote live>{tt.loading}</PuNote>
            ) : targets.isError ? (
              <PuNote tone="bad">{errorText(targets.error, tt.loadFailed)}</PuNote>
            ) : items.length === 0 ? (
              <PuEmpty title={tt.empty} hint={tt.emptyHint} />
            ) : (
              <ul className="pu-list pfr-list" aria-label={tt.title}>
                {items.map((item) => (
                  <li key={item.workOrderId}>
                    <TargetRow
                      item={item}
                      uomCode={targets.data.uomCode}
                      selected={target?.workOrderId === item.workOrderId}
                      disabled={create.isPending}
                      onPick={() => {
                        setPicked(item.workOrderId);
                        setError(null);
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </PuSection>

          <PuSection title={tt.qtyLabel} className="pfr-qty" split>
            <div className="pfr-qty-main">
              <PuField label={tt.qtyLabel} required>
                <div className="pu-row">
                  <PuInput
                    value={qtyText}
                    aria-label={tt.qtyLabel}
                    numeric
                    target
                    need={qtyText === ''}
                    inputMode="none"
                    readOnly
                  />
                  <span className="pu-unit">{lot.uomCode}</span>
                </div>
              </PuField>
              <span className="pfr-hint">
                {tt.qtyHint(withUnit(lot.remainingQty, lot.uomCode))}
              </span>
              {problem === 'over' && (
                <PuNote tone="bad">{tt.over(qtyFormat.format(lot.remainingQty))}</PuNote>
              )}
            </div>
            <div
              onMouseDown={(event) => {
                event.preventDefault();
              }}
            >
              <PuKeypad
                targetLabel={tt.qtyLabel}
                showTarget={false}
                decimal
                disabled={create.isPending}
                onKey={(key) => {
                  /* 처음 값이 보이는 채로 숫자를 누르면 그 값을 지우고 새로 적는다(지우기는 처음 값에서 한 글자). */
                  setTyped((text) =>
                    applyKeypadKey(text ?? (key === 'back' ? qtyText : ''), key, { decimal: true }),
                  );
                  setError(null);
                }}
                onClearAll={() => {
                  setTyped('');
                }}
              />
            </div>
          </PuSection>
        </PuCols>
      </PuScreen>
    </>
  );
};

export const TargetRow = ({
  item,
  uomCode,
  selected,
  disabled,
  onPick,
}: {
  item: TransferTarget;
  uomCode: string;
  selected: boolean;
  disabled: boolean;
  onPick: () => void;
}) => {
  const t = words().transfer;
  const status = TARGET_STATUS[item.statusCode];
  const start = formatPlantDateTime(item.plannedStartAt);

  return (
    <button
      type="button"
      className={`pu-item${selected ? ' is-selected' : ''}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onPick}
    >
      <span className="pu-item-top">
        <span className="no">{item.workOrderNo}</span>
        <span className="chips">
          {status !== undefined && (
            <PuChip tone={status.tone}>{messages.workStart.list.status[status.key]}</PuChip>
          )}
        </span>
      </span>
      <span className="pu-item-sub pfr-target-sub">
        <span className="pfr-target-item">{`${item.itemCode} ${item.itemName}`}</span>
        {start !== null && <span>{t.plannedStart(start)}</span>}
        <span className="pfr-returnable">{t.required(withUnit(item.requiredQty, uomCode))}</span>
      </span>
    </button>
  );
};
