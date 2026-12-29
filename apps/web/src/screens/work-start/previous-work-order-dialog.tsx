import { messages } from '@omf-mes/i18n';

import { PuButton, PuConfirm } from '../../patterns/pop-uniform';
import { usePopProcessGate } from '../../patterns/pop-process-gate';
import { WorkOrderCloseDialog } from '../production-result/wo-close-dialog';
import type { PreviousWorkOrder } from './previous-work-order';

const t = messages.workStart.previousWorkOrder;

export const PreviousWorkOrderDialog = ({
  previous,
  workerNo,
  terminalId,
  uomLabel,
  onClosed,
  onStartAnyway,
  onCancel,
}: {
  previous: PreviousWorkOrder;
  workerNo: string | null;
  terminalId: number | null;
  uomLabel: string;
  onClosed: () => void;
  onStartAnyway: () => void;
  onCancel: () => void;
}) => {
  const { workOrder, kind } = previous;
  const resultGate = usePopProcessGate({
    terminalId,
    processId: workOrder.processId ?? null,
    flag: 'canInputResult',
  });

  if (kind !== 'closable') {
    return (
      <PuConfirm
        title={t.openTitle}
        confirmLabel={t.startAnyway}
        onConfirm={onStartAnyway}
        onCancel={onCancel}
      >
        {kind === 'notAllowed'
          ? t.notAllowed(workOrder.workOrderNo)
          : t.pendingResults(workOrder.workOrderNo)}
      </PuConfirm>
    );
  }

  return (
    <WorkOrderCloseDialog
      workOrderId={workOrder.workOrderId}
      workOrderNo={workOrder.workOrderNo}
      workerNo={workerNo}
      terminalId={terminalId}
      uomLabel={uomLabel}
      canInputResult={resultGate.verdict === 'allowed'}
      title={t.title(workOrder.workOrderNo)}
      lead={t.lead}
      confirmLabel={t.confirm}
      blockedAction={<PuButton onClick={onStartAnyway}>{t.startAnyway}</PuButton>}
      onClosed={onClosed}
      onCancel={onCancel}
    />
  );
};
