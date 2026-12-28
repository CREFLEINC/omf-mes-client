import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { formatBaseQty } from '../../patterns/package-qty';
import { PuButton, PuChip, PuConfirm, PuKv, PuNote, puToast } from '../../patterns/pop-uniform';
import { oqcInspectionKeys } from '../oqc-inspection/queries';
import { judgmentTone } from './judgment';
import {
  cancelBlockedCodeOfError,
  type LotOqcCancelResult,
  type LotOqcCancelTarget,
} from './lot-model';
import { useCancelLotOqc } from './lot-queries';
import { defectBoxNameOf } from './lot-removal';

const t = messages.popLotOqc.cancel;
const judgmentNames = messages.oqcInspection.shipment.judgments;

const cancelledTextOf = (
  { itemName, uomCode, workOrderNo }: LotOqcCancelTarget,
  { cancelledNonconformanceNo, remainingDefectLot }: LotOqcCancelResult,
): string => {
  if (remainingDefectLot != null) {
    return t.doneWithRemaining(
      itemName,
      defectBoxNameOf(workOrderNo),
      formatBaseQty(remainingDefectLot.totalQty, uomCode),
    );
  }

  return cancelledNonconformanceNo === null
    ? t.done(itemName)
    : t.doneWithNonconformance(itemName, cancelledNonconformanceNo);
};

export const useLotOqcCancel = ({
  workerNo,
  online,
  onCancelled,
  onRefused,
}: {
  workerNo: string | null;
  online: boolean;
  onCancelled: (target: LotOqcCancelTarget, result: LotOqcCancelResult) => void;
  onRefused: () => void;
}) => {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<LotOqcCancelTarget | null>(null);

  const refreshRequests = (): void => {
    void queryClient.invalidateQueries({ queryKey: oqcInspectionKeys.queues() });
    void queryClient.invalidateQueries({ queryKey: [...oqcInspectionKeys.all, 'detail'] });
    void queryClient.invalidateQueries({ queryKey: [...oqcInspectionKeys.all, 'rounds'] });
  };

  const request = useCancelLotOqc({
    onCancelled: (result: LotOqcCancelResult) => {
      if (target === null) return;
      puToast(cancelledTextOf(target, result), 'ok');
      setTarget(null);
      refreshRequests();
      onCancelled(target, result);
    },
    onFailed: (error) => {
      if (cancelBlockedCodeOfError(error) === null) return;
      refreshRequests();
      onRefused();
    },
  });

  return {
    target,
    available: workerNo !== null && online,
    isCancelling: request.isCancelling,
    error: request.error,
    ask: (next: LotOqcCancelTarget) => {
      request.reset();
      setTarget(next);
    },
    dismiss: () => {
      if (!request.isCancelling) setTarget(null);
    },
    confirm: () => {
      if (target === null || workerNo === null || request.isCancelling) return;
      request.cancel(target.inspectionResultId, workerNo);
    },
  };
};

export type LotOqcCancelForm = ReturnType<typeof useLotOqcCancel>;

export const PopLotCancelButton = ({
  form,
  target,
  disabled,
  small = false,
}: {
  form: LotOqcCancelForm;
  target: LotOqcCancelTarget;
  disabled: boolean;
  small?: boolean;
}) => (
  <PuButton
    size={small ? 'sm' : undefined}
    disabled={disabled || !form.available}
    onClick={() => {
      form.ask(target);
    }}
  >
    {t.button}
  </PuButton>
);

export const PopLotCancelBlocked = ({ text }: { text: string }) => (
  <p className="oqc-cancel-blocked">
    <b>{t.blockedTitle}</b> {text}
  </p>
);

export const PopLotCancelDialog = ({ form }: { form: LotOqcCancelForm }) => {
  if (form.target === null) return null;
  const { target } = form;
  const blockedCode = cancelBlockedCodeOfError(form.error);

  return (
    <PuConfirm
      title={t.title}
      confirmLabel={form.isCancelling ? t.cancelling : t.button}
      cancelLabel={t.close}
      busy={form.isCancelling}
      confirmDisabled={blockedCode !== null}
      onConfirm={form.confirm}
      onCancel={form.dismiss}
    >
      {blockedCode !== null ? (
        <PuNote tone="bad">{t.blocked[blockedCode]}</PuNote>
      ) : (
        <SaveErrorBanner error={form.error} />
      )}
      <PuKv
        items={[
          { label: t.item, value: target.itemName },
          { label: messages.popLotOqc.lot.lotNo, value: target.lotNo },
          {
            label: messages.popLotOqc.entry.judgment,
            value: (
              <PuChip tone={judgmentTone(target.judgment)}>{judgmentNames[target.judgment]}</PuChip>
            ),
          },
          ...(target.defectLotNo === null
            ? []
            : [
                {
                  label: t.removed,
                  value: t.lotQty(
                    target.defectLotNo,
                    formatBaseQty(target.removedQty, target.uomCode),
                  ),
                },
              ]),
          ...target.refills.map((refill) => ({
            label: t.refilled,
            value: t.lotQty(refill.lotNo, formatBaseQty(refill.qty, target.uomCode)),
          })),
        ]}
      />
      {blockedCode === null && (
        <PuNote>
          {target.judgment === 'REJECTED'
            ? t.bodyRejected
            : target.defectLotNo === null
              ? t.body
              : target.isDefectPooled
                ? `${t.bodyRemoval} ${t.bodyPooled(
                    defectBoxNameOf(target.workOrderNo),
                    formatBaseQty(target.removedQty, target.uomCode),
                  )}`
                : t.bodyRemoval}
        </PuNote>
      )}
    </PuConfirm>
  );
};
