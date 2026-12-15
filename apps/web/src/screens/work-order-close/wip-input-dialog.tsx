import { AlertBanner, Button, Dialog, TextArea, TextField, useToast } from '@crefle/web-ui';
import { DatePicker } from '../../patterns/date-picker';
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
const REASON_MAX_LENGTH = 500;

export interface WipInputDialogProps {
  workOrderId: number;
  workOrderNo: string;
  wip: WorkOrderWipReconcile;
  onClose: () => void;
}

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
