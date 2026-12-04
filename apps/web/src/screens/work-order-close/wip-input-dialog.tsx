import {
  AlertBanner,
  Button,
  DatePicker,
  Dialog,
  TextArea,
  TextField,
  useToast,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type JSX } from 'react';

import { InfoFacts, type InfoFact } from '../../patterns/info-facts';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { Select } from '../../patterns/select';
import { noWorkOrder } from '../../patterns/wip-candidate-work-order';
import { parseAdjustQty } from './adjustment-dialog';
import {
  adjustmentErrorText,
  formatFinalCloseQty,
  formatQtyNumber,
  wipInputDefaultQty,
} from './final-close-model';
import { useWipInputConfirmMutation } from './mutations';
import {
  useWipCandidates,
  type WipCandidate,
  type WipCandidateSort,
  type WorkOrderWipReconcile,
} from './queries';
import { wipOperationText } from './wip-reconcile-row';

const t = messages.workOrderClose.finalClose.wipReconcile;
const d = t.dialog;
const r = t.recheck;
/** 서버가 받는 사유 길이의 상한(계약 `WipInputConfirmCreate.reason` maxLength 500). */
const REASON_MAX_LENGTH = 500;

export interface WipInputDialogProps {
  workOrderId: number;
  workOrderNo: string;
  wip: WorkOrderWipReconcile;
  onClose: () => void;
}

/**
 * [반제품 투입 확인](피처 018 FR-008b·c · 계약 §2·§3 · 시안 ② · ④) — 빠진 반제품 투입을 최종 마감 전에 메운다.
 *
 * - 후보는 POP 「반제품 목록에서 고르기」와 같은 조회(같은 품목 · 앞 공정 · 정상 · 남은 > 0). 정렬 최근 순 기본, 생산일은
 *   날짜 칸 하나(처음 비움 = 전체 · 시안 ②).
 * - LOT 을 고르면 수량 처음 값 = min(부족, 그 LOT 남은)(시안 ④). 수량 ≤ 남은, 사유 필수 — 빈 칸은 단추만 잠그고 넘친 양만
 *   칸 아래에 알린다(이 화면의 다른 대화와 같은 관용구). 막는 것은 서버다(409 「남은 수량을 넘습니다 (남은 n)」).
 * - ⛔ 취소 오퍼레이션이 없다(K-1) — [다음]에서 LOT · 수량 · 남은 변화 · 부족 변화 · 사유를 한 번 더 보이고 [등록]은 멱등 키로
 *   한 번만 나간다. 거절되면 앞 단계로 돌아가 그 말을 보인다.
 */
export const WipInputDialog = ({
  workOrderId,
  workOrderNo,
  wip,
  onClose,
}: WipInputDialogProps): JSX.Element => {
  const toast = useToast();
  const [sort, setSort] = useState<WipCandidateSort>('desc');
  const [producedOn, setProducedOn] = useState<string | null>(null);
  const [picked, setPicked] = useState<WipCandidate | null>(null);
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [step, setStep] = useState<'pick' | 'recheck'>('pick');
  /*
   * [다음]을 한 번 눌렀는가 — 빈 사유 칸의 오류색은 그 뒤에만(018 실제 앱 확인 W-02-05). 처음부터 분홍이면 아직 손대지 않은
   * 칸을 틀렸다고 말한다.
   */
  const [tried, setTried] = useState(false);
  const noteId = useId();
  const candidates = useWipCandidates(workOrderId, sort, producedOn, true);
  const items = candidates.data?.items ?? [];
  const uom = wip.uomCode;
  const fmt = (value: number, unit: string = uom): string => formatFinalCloseQty(value, unit);

  const create = useWipInputConfirmMutation({
    workOrderId,
    onSuccess: () => {
      if (picked !== null)
        toast.show({
          variant: 'success',
          description: t.saved(picked.lotNo, fmt(Number(qty), picked.uomCode)),
        });
      onClose();
    },
  });
  /* 거절되면 앞 단계로 — 수량 · 사유 칸 아래나 창 위에 서버 문구를 보인다. */
  const error = create.error;
  const hasFieldError = Object.keys(create.fieldErrors).length > 0;
  useEffect(() => {
    if (error !== null || hasFieldError) setStep('pick');
  }, [error, hasFieldError]);

  const parsedQty = parseAdjustQty(qty);
  const trimmedReason = reason.trim();
  const overText =
    picked !== null && parsedQty !== null && parsedQty > picked.remainingQty
      ? d.over(formatQtyNumber(picked.remainingQty))
      : null;
  const reasonTooLong = trimmedReason.length > REASON_MAX_LENGTH ? d.reasonTooLong : null;
  const reasonMissing = trimmedReason === '';
  /* 빈 사유는 단추를 잠그지 않는다 — 누르면 칸 아래에 「사유를 입력하세요」. */
  const blocked =
    picked === null || parsedQty === null || overText !== null || reasonTooLong !== null;

  const pick = (candidate: WipCandidate): void => {
    setPicked(candidate);
    setQty(String(wipInputDefaultQty(wip.shortageQty, candidate.remainingQty)));
    create.clearFieldError('qty');
    create.clearFieldError('inputQty');
    create.clearFieldError('lotId');
  };

  const facts: InfoFact[] = [
    { label: d.workOrder, value: d.workOrderValue(workOrderNo, ''), isKey: true },
    {
      label: d.source,
      value: d.sourceValue(`${wip.itemCode} ${wip.itemName}`.trim(), wipOperationText(wip)),
    },
    {
      label: d.reconcile,
      value: d.reconcileValue(
        formatQtyNumber(wip.producedQty),
        formatQtyNumber(wip.wipInputQty),
        fmt(wip.shortageQty),
      ),
    },
  ];

  if (step === 'recheck' && picked !== null && parsedQty !== null) {
    const remainingAfter = Number((picked.remainingQty - parsedQty).toFixed(6));
    const shortageAfter = Math.max(0, Number((wip.shortageQty - parsedQty).toFixed(6)));
    const recheckFacts: InfoFact[] = [
      { label: d.workOrder, value: workOrderNo, isKey: true },
      { label: r.lot, value: picked.lotNo },
      {
        label: r.producedOn,
        value: r.producedOnValue(picked.producedOn, noWorkOrder(picked.workOrderNo)),
      },
      {
        label: r.qty,
        value: r.qtyValue(
          fmt(parsedQty, picked.uomCode),
          formatQtyNumber(picked.remainingQty),
          formatQtyNumber(remainingAfter),
        ),
      },
      {
        label: r.shortage,
        value: r.shortageValue(formatQtyNumber(wip.shortageQty), formatQtyNumber(shortageAfter)),
      },
      { label: r.reason, value: trimmedReason },
    ];

    return (
      <Dialog
        className="dialog-icon-check"
        open
        size="sm"
        role="alertdialog"
        title={r.title}
        closeOnBackdropClick={false}
        onClose={() => {
          if (!create.isSaving) setStep('pick');
        }}
        footer={
          <>
            <Button variant="outlined" disabled={create.isSaving} onClick={() => setStep('pick')}>
              {r.back}
            </Button>
            <Button
              loading={create.isSaving}
              onClick={() => {
                if (create.isSaving) return;
                create.write({ lotId: picked.lotId, qty: parsedQty, reason: trimmedReason });
              }}
            >
              {r.submit}
            </Button>
          </>
        }
      >
        <div className="work-order-close-adjust-body">
          <InfoFacts rows={[recheckFacts]} />
          <AlertBanner variant="warning">
            <b>{r.irreversibleTitle}</b> {r.irreversible}
          </AlertBanner>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      size="lg"
      className={`dialog-icon-edit work-order-close-adjust-dialog work-order-close-wip-dialog${tried ? ' is-tried' : ''}`}
      title={d.title}
      closeOnBackdropClick={false}
      onClose={() => {
        if (!create.isSaving) onClose();
      }}
      footer={
        <>
          <span className="field-note work-order-close-wip-next-note">{d.nextNote}</span>
          <Button variant="outlined" onClick={onClose}>
            {d.cancel}
          </Button>
          <Button
            aria-describedby={overText !== null ? noteId : undefined}
            disabled={blocked}
            onClick={() => {
              setTried(true);
              if (reasonMissing) return;
              create.reset();
              setStep('recheck');
            }}
          >
            {d.next}
          </Button>
        </>
      }
    >
      <div className="work-order-close-adjust-body">
        {error !== null && (
          <AlertBanner variant="error">{adjustmentErrorText(error, t.failed)}</AlertBanner>
        )}
        <InfoFacts rows={[facts]} />
        <div className="work-order-close-wip-ctl">
          <Select
            aria-label={d.sort}
            value={sort}
            options={[
              { value: 'desc', label: d.sortDesc },
              { value: 'asc', label: d.sortAsc },
            ]}
            onChange={(value) => setSort(value === 'asc' ? 'asc' : 'desc')}
          />
          <DatePicker
            clearable
            aria-label={d.producedOn}
            placeholder={d.producedOnAll}
            value={producedOn}
            onChange={(value) => setProducedOn(value)}
          />
          {candidates.data !== undefined && (
            <span className="field-note work-order-close-wip-count" aria-live="polite">
              {d.count(items.length)}
            </span>
          )}
        </div>
        {candidates.isPending ? (
          <p role="status" className="field-note">
            {d.loading}
          </p>
        ) : candidates.isError ? (
          <AlertBanner
            variant="error"
            action={
              <Button onClick={() => void candidates.refetch()}>{messages.common.retry}</Button>
            }
          >
            {d.loadFailed}
          </AlertBanner>
        ) : items.length === 0 ? (
          <p role="status" className="field-note">
            {d.empty}
            {producedOn === null ? '' : ` ${d.emptyDay(producedOn)}`}
          </p>
        ) : (
          <div
            className="wide-table work-order-close-table work-order-final-close-table work-order-close-wip-candidates"
            {...rowPickHandlers}
          >
            <table>
              <caption className="visually-hidden">{d.title}</caption>
              <thead>
                <tr>
                  <th scope="col">{d.columns.lot}</th>
                  <th scope="col">{d.columns.producedOn}</th>
                  <th scope="col">{d.columns.workOrder}</th>
                  <th scope="col" className="is-number">
                    {d.columns.remaining}
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const selected = picked?.lotId === item.lotId;
                  return (
                    <tr key={item.lotId} aria-selected={selected}>
                      <td>
                        <button
                          type="button"
                          className={`${ROW_PICK_CLASS} is-mono`}
                          aria-pressed={selected}
                          aria-label={d.pickLot(item.lotNo)}
                          onClick={() => pick(item)}
                        >
                          {item.lotNo}
                        </button>
                      </td>
                      <td data-align="center">{item.producedOn}</td>
                      <td>
                        <span className="work-order-final-close-item">
                          <span className="is-mono">{noWorkOrder(item.workOrderNo)}</span>
                          {item.productionPlanNo !== undefined && (
                            <span className="field-note">{item.productionPlanNo}</span>
                          )}
                        </span>
                      </td>
                      <td className="is-number" data-align="end">
                        <b>{formatQtyNumber(item.remainingQty)}</b> {item.uomCode}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {candidates.data?.truncated === true && <p className="field-note">{d.truncated}</p>}
        <div className="work-order-close-wip-fields">
          <TextField
            label={d.qty(picked?.uomCode ?? uom)}
            required
            fullWidth
            inputMode="decimal"
            className="work-order-close-adjust-qty"
            disabled={picked === null}
            value={qty}
            error={create.fieldErrors.qty ?? create.fieldErrors.inputQty ?? overText ?? undefined}
            helperText={
              picked === null
                ? d.pickFirst
                : d.qtyHint(fmt(picked.remainingQty, picked.uomCode), fmt(wip.shortageQty))
            }
            onChange={(event) => {
              setQty(event.target.value);
              create.clearFieldError('qty');
              create.clearFieldError('inputQty');
            }}
          />
          <TextArea
            label={d.reason}
            required
            fullWidth
            containerClassName="work-order-close-wip-reason"
            rows={2}
            maxLength={REASON_MAX_LENGTH}
            value={reason}
            error={
              create.fieldErrors.reason ??
              reasonTooLong ??
              (tried && reasonMissing ? d.reasonRequired : undefined)
            }
            helperText={d.reasonHint}
            onChange={(event) => {
              setReason(event.target.value);
              create.clearFieldError('reason');
            }}
          />
        </div>
        {overText !== null && (
          <span className="visually-hidden" id={noteId}>
            {overText}
          </span>
        )}
      </div>
    </Dialog>
  );
};
