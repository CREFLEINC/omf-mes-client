import {
  AlertBanner,
  Button,
  Dialog,
  Radio,
  RadioGroup,
  TextArea,
  TextField,
  useToast,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type JSX } from 'react';

import { InfoFacts, type InfoFact } from '../../patterns/info-facts';
import {
  adjustmentErrorText,
  fieldReturnAvailableOf,
  formatFinalCloseQty,
  formatQtyNumber,
  isStockUnconfirmed,
  scrapAvailableOf,
} from './final-close-model';
import { useCloseAdjustmentCreateMutation } from './mutations';
import {
  useFillLotBalances,
  useFillLotByNo,
  useWorkOrderCloseWarehouses,
  type IssuedLotRow,
  type WorkOrderCloseAdjustmentCreate,
  type WorkOrderFinalClosePreviewMaterial,
} from './queries';
import { StockUnconfirmedConfirm } from './stock-unconfirmed-confirm';

const t = messages.workOrderClose.finalClose;
const a = t.adjust;
/** 서버가 받는 사유 길이의 상한(data-model `reason_text varchar(500)`). */
const REASON_MAX_LENGTH = 500;

export type AdjustTarget =
  | {
      kind: 'FIELD_RETURN' | 'SCRAP' | 'INPUT_CONFIRM';
      lot: IssuedLotRow;
      material: WorkOrderFinalClosePreviewMaterial;
    }
  | { kind: 'FILL'; material: WorkOrderFinalClosePreviewMaterial; shortageQty: number };

export interface AdjustmentDialogProps {
  workOrderId: number;
  workOrderNo: string;
  target: AdjustTarget;
  onClose: () => void;
}

/** 수량 칸 글 → 수(0 보다 큰 유한수만). */
export const parseAdjustQty = (text: string): number | null => {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value > 0 ? value : null;
};

const titleOf = (target: AdjustTarget): string =>
  target.kind === 'FIELD_RETURN'
    ? a.fieldReturn.title
    : target.kind === 'SCRAP'
      ? a.scrap.title
      : target.kind === 'FILL'
        ? a.fill.title
        : a.inputConfirm.title;

/**
 * 소모 조정 등록 대화 넷(020 시안 ③) — 현장 반납 · 사용 후 폐기(사유) · 채움(LOT · 수량 · 줄일 곳) · 투입 확인(사유).
 * 수량은 재고 단위. 「가능 양」은 서버 미리보기 LOT 줄로 미리 알리고(I-1), 막는 것은 서버다 — 서버 거절 문구는 그대로
 * 보인다. 채움 409 `STOCK_UNCONFIRMED` 는 작은 확인 대화를 한 번 더 띄우고 `stockUnconfirmed: true` 로 다시 보낸다.
 */
export const AdjustmentDialog = ({
  workOrderId,
  workOrderNo,
  target,
  onClose,
}: AdjustmentDialogProps): JSX.Element => {
  const toast = useToast();
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [lotInput, setLotInput] = useState('');
  const [lookupNo, setLookupNo] = useState<string | null>(null);
  const [balanceId, setBalanceId] = useState('');
  const [stockAsk, setStockAsk] = useState<WorkOrderCloseAdjustmentCreate | null>(null);
  const noteId = useId();
  const isFill = target.kind === 'FILL';
  const uom = target.material.uomCode;
  const fmt = (value: number): string => formatFinalCloseQty(value, uom);

  const fillLot = useFillLotByNo(isFill ? lookupNo : null);
  const foundLot = fillLot.data ?? null;
  const balances = useFillLotBalances(isFill && foundLot !== null ? foundLot.lotId : null);
  const warehouses = useWorkOrderCloseWarehouses(isFill && (balances.data?.length ?? 0) > 1);

  const create = useCloseAdjustmentCreateMutation({
    workOrderId,
    onSuccess: (record) => {
      setStockAsk(null);
      toast.show({
        variant: 'success',
        description: a.saved(t.records.kinds[record.kind], record.lotNo),
      });
      onClose();
    },
  });

  const lotNo = target.kind === 'FILL' ? (foundLot?.lotNo ?? '') : target.lot.lotNo;
  const available =
    target.kind === 'FIELD_RETURN'
      ? fieldReturnAvailableOf(target.lot)
      : target.kind === 'SCRAP'
        ? scrapAvailableOf(target.lot)
        : target.kind === 'FILL'
          ? target.shortageQty
          : null;
  const parsedQty = parseAdjustQty(qty);
  const trimmedReason = reason.trim();
  const needsReason = target.kind === 'SCRAP' || target.kind === 'INPUT_CONFIRM';
  const needsQty = target.kind !== 'INPUT_CONFIRM';

  /*
   * 칸 검사 — 빈 칸은 단추만 잠그고, 넘친 양·글자 수만 칸 아래에 알린다(세션 강제 종료 대화와 같은 관용구). 채움은
   * 서버가 상한을 두지 않는다 — 「모자란 양 n 까지」는 안내만이고, 넘기면 남음이 되어 대조가 최종 마감을 막는다.
   */
  const overText =
    target.kind !== 'FILL' && parsedQty !== null && available !== null && parsedQty > available
      ? a.over(formatQtyNumber(available))
      : null;
  const reasonTooLong = trimmedReason.length > REASON_MAX_LENGTH ? a.reasonTooLong : null;
  const blocked =
    (needsQty && parsedQty === null) ||
    overText !== null ||
    (needsReason && trimmedReason === '') ||
    reasonTooLong !== null ||
    (isFill && foundLot === null);

  const bodyOf = (): WorkOrderCloseAdjustmentCreate | null => {
    if (target.kind === 'FILL') {
      if (foundLot === null || parsedQty === null) return null;
      return {
        kind: 'FILL',
        lotId: foundLot.lotId,
        qty: parsedQty,
        ...(balanceId === '' ? {} : { balanceId: Number(balanceId) }),
      };
    }
    if (target.kind === 'INPUT_CONFIRM')
      return { kind: 'INPUT_CONFIRM', lotId: target.lot.lotId, reason: trimmedReason };
    if (parsedQty === null) return null;
    return {
      kind: target.kind,
      lotId: target.lot.lotId,
      qty: parsedQty,
      ...(trimmedReason === '' ? {} : { reason: trimmedReason }),
    };
  };

  const submit = (): void => {
    const body = bodyOf();
    if (body === null || create.isSaving) return;
    create.write(body);
  };

  /* 재고 없음(409) — 확인 대화를 띄운다. 거절 문구 자리에는 내지 않는다. */
  const error = create.error;
  const stockUnconfirmed = error !== null && isStockUnconfirmed(error);
  const askBody = stockUnconfirmed
    ? bodyOf()
    : stockAsk !== null && create.isSaving
      ? stockAsk
      : null;

  const facts: InfoFact[] =
    target.kind === 'FILL'
      ? [
          { label: a.workOrder, value: workOrderNo, isKey: true },
          {
            label: a.material,
            value: a.fill.materialValue(
              target.material.itemCode,
              target.material.itemName,
              fmt(target.shortageQty),
            ),
          },
        ]
      : [
          { label: a.workOrder, value: workOrderNo, isKey: true },
          ...(target.kind === 'INPUT_CONFIRM'
            ? [{ label: a.process, value: a.inputConfirm.processValue }]
            : [
                {
                  label: a.material,
                  value: a.materialValue(target.material.itemCode, target.material.itemName),
                },
              ]),
          { label: a.lot, value: target.lot.lotNo },
          ...(target.kind === 'INPUT_CONFIRM'
            ? [
                {
                  label: a.inputConfirm.remaining,
                  value: a.inputConfirm.remainingValue(fmt(target.lot.remainingQty)),
                },
              ]
            : [
                {
                  label:
                    target.kind === 'FIELD_RETURN' ? a.fieldReturn.available : a.scrap.available,
                  value: a.availableValue(
                    fmt(available ?? 0),
                    formatQtyNumber(target.lot.issuedQty),
                    formatQtyNumber(
                      target.kind === 'FIELD_RETURN'
                        ? target.lot.fieldReturnQty
                        : target.lot.returnedQty,
                    ),
                    formatQtyNumber(target.lot.scrappedQty),
                  ),
                },
              ]),
        ];

  const balanceOptions = balances.data ?? [];
  const warehouseName = (id: number | null): string =>
    id === null ? a.fill.balanceUnknown : (warehouses.data?.get(id) ?? a.fill.balanceUnknown);

  return (
    <>
      <Dialog
        open
        size="md"
        className="dialog-icon-edit work-order-close-adjust-dialog"
        title={titleOf(target)}
        closeOnBackdropClick={false}
        onClose={() => {
          if (!create.isSaving) onClose();
        }}
        footer={
          <>
            <Button variant="outlined" disabled={create.isSaving} onClick={onClose}>
              {a.cancel}
            </Button>
            <Button
              aria-describedby={blocked && overText !== null ? noteId : undefined}
              disabled={blocked || create.isSaving}
              loading={create.isSaving}
              onClick={submit}
            >
              {a.submit}
            </Button>
          </>
        }
      >
        <div className="work-order-close-adjust-body">
          {error !== null && !stockUnconfirmed && (
            <AlertBanner variant="error">{adjustmentErrorText(error, a.failed)}</AlertBanner>
          )}
          <InfoFacts rows={[facts]} />
          {isFill && (
            <div className="work-order-close-adjust-lot">
              <TextField
                label={a.lot}
                required
                fullWidth
                placeholder={a.fill.lotPlaceholder}
                value={lotInput}
                error={
                  create.fieldErrors.lotId ??
                  (lookupNo !== null && fillLot.data === null
                    ? a.fill.lotNotFound
                    : fillLot.isError
                      ? a.fill.lotLookupFailed
                      : undefined)
                }
                helperText={a.fill.lotHint}
                onChange={(event) => {
                  setLotInput(event.target.value);
                  setLookupNo(null);
                  setBalanceId('');
                  create.clearFieldError('lotId');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') setLookupNo(lotInput.trim());
                }}
                onBlur={() => {
                  if (lotInput.trim() !== '') setLookupNo(lotInput.trim());
                }}
              />
              <Button
                variant="outlined"
                disabled={lotInput.trim() === ''}
                onClick={() => setLookupNo(lotInput.trim())}
              >
                {a.fill.lotFind}
              </Button>
            </div>
          )}
          {isFill && foundLot !== null && balances.data !== undefined && (
            <div className="work-order-close-adjust-balance">
              {balanceOptions.length === 0 ? (
                <p className="field-note">{a.fill.noBalance}</p>
              ) : balanceOptions.length === 1 ? (
                <p className="field-note">
                  {`${a.fill.balance}: ${a.fill.balanceAvailable(fmt(balanceOptions[0]?.availableQty ?? 0))}`}
                </p>
              ) : (
                <>
                  <RadioGroup
                    name="work-order-close-fill-balance"
                    aria-label={a.fill.balance}
                    value={balanceId}
                    onChange={(value) => {
                      setBalanceId(value);
                      create.clearFieldError('balanceId');
                    }}
                  >
                    {balanceOptions.map((option) => (
                      <Radio key={option.balanceId} value={String(option.balanceId)}>
                        {`${warehouseName(option.warehouseId)} ${a.fill.balanceAvailable(fmt(option.availableQty))}`}
                      </Radio>
                    ))}
                  </RadioGroup>
                  <p className="field-note">{create.fieldErrors.balanceId ?? a.fill.balanceHint}</p>
                </>
              )}
            </div>
          )}
          {needsQty && (
            <TextField
              label={
                target.kind === 'FIELD_RETURN'
                  ? a.fieldReturn.qty(uom)
                  : target.kind === 'SCRAP'
                    ? a.scrap.qty(uom)
                    : a.fill.qty(uom)
              }
              required
              fullWidth
              inputMode="decimal"
              className="work-order-close-adjust-qty"
              value={qty}
              error={create.fieldErrors.qty ?? overText ?? undefined}
              helperText={
                target.kind === 'FIELD_RETURN'
                  ? a.fieldReturn.hint
                  : target.kind === 'FILL'
                    ? a.fill.qtyHint(fmt(target.shortageQty))
                    : undefined
              }
              onChange={(event) => {
                setQty(event.target.value);
                create.clearFieldError('qty');
              }}
            />
          )}
          {overText !== null && (
            <span className="visually-hidden" id={noteId}>
              {overText}
            </span>
          )}
          {target.kind !== 'FILL' && (
            <TextArea
              label={target.kind === 'FIELD_RETURN' ? a.remark : a.reason}
              required={needsReason}
              fullWidth
              rows={2}
              maxLength={REASON_MAX_LENGTH}
              value={reason}
              error={create.fieldErrors.reason ?? reasonTooLong ?? undefined}
              helperText={
                target.kind === 'SCRAP'
                  ? a.scrap.reasonHint
                  : target.kind === 'INPUT_CONFIRM'
                    ? a.inputConfirm.reasonHint
                    : undefined
              }
              onChange={(event) => {
                setReason(event.target.value);
                create.clearFieldError('reason');
              }}
            />
          )}
          {target.kind === 'SCRAP' && <p className="field-note">{a.scrap.ledgerNote}</p>}
        </div>
      </Dialog>
      {askBody !== null && askBody.kind === 'FILL' && (
        <StockUnconfirmedConfirm
          lotNo={lotNo}
          qtyText={fmt(askBody.qty ?? 0)}
          availableText={(() => {
            const chosen =
              balanceId === ''
                ? balanceOptions.length === 1
                  ? balanceOptions[0]
                  : undefined
                : balanceOptions.find((option) => String(option.balanceId) === balanceId);
            return chosen === undefined ? null : fmt(chosen.availableQty);
          })()}
          isSubmitting={create.isSaving}
          onCancel={() => {
            setStockAsk(null);
            create.reset();
          }}
          onConfirm={() => {
            setStockAsk(askBody);
            create.write({ ...askBody, stockUnconfirmed: true });
          }}
        />
      )}
    </>
  );
};
