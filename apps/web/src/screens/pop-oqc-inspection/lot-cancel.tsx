import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { PuButton, PuChip, PuConfirm, PuKv, PuNote, puToast } from '../../patterns/pop-uniform';
import { oqcInspectionKeys } from '../oqc-inspection/queries';
import { judgmentTone } from './judgment';
import {
  cancelBlockedCodeOfError,
  type LotOqcCancelBlockedCode,
  type LotOqcCancelResult,
  type LotOqcJudgmentCode,
} from './lot-model';
import { useCancelLotOqc } from './lot-queries';

const t = messages.popLotOqc.cancel;
const judgmentNames = messages.oqcInspection.shipment.judgments;

export interface LotOqcCancelTarget {
  inspectionResultId: number;
  lotNo: string;
  itemName: string;
  judgment: LotOqcJudgmentCode;
}

export const useLotOqcCancel = ({
  workerNo,
  online,
  onCancelled,
  onRefused,
}: {
  workerNo: string | null;
  online: boolean;
  onCancelled: (target: LotOqcCancelTarget) => void;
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
      puToast(
        result.cancelledNonconformanceNo === null
          ? t.done(target.itemName)
          : t.doneWithNonconformance(target.itemName, result.cancelledNonconformanceNo),
        'ok',
      );
      setTarget(null);
      refreshRequests();
      onCancelled(target);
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

export const PopLotCancelBlocked = ({ code }: { code: LotOqcCancelBlockedCode }) => (
  <p className="oqc-cancel-blocked">
    <b>{t.blockedTitle}</b> {t.blocked[code]}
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
        ]}
      />
      {blockedCode === null && (
        <PuNote>{target.judgment === 'REJECTED' ? t.bodyRejected : t.body}</PuNote>
      )}
    </PuConfirm>
  );
};
