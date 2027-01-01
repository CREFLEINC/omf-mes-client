import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';

import { PuButton, puToast } from '../../patterns/pop-uniform';
import { unsentInputCount } from '../material-input-scan/outbox';
import { pendingInputsOf } from '../material-input-scan/pending-input';
import type { FlowGateVerdict } from './flow-gating';
import { CLOSABLE_STATUSES } from './wo-close';
import { WorkOrderCloseDialog } from './wo-close-dialog';

const t = messages.productionResult.flow.woClose;

export interface WorkOrderCloseActionProps {
  workOrderId: number;
  workOrderNo: string;
  statusCode: string;
  workerNo: string | null;
  terminalId: number | null;
  gate: FlowGateVerdict;
  canInputResult?: boolean;
  isOnline: boolean;
  pendingCount: number;
  uomLabel: string;
  variant?: 'filled' | 'outlined';
  reasonId?: string;
  onClosed?: () => void;
}

export type CloseBlockInput = Pick<
  WorkOrderCloseActionProps,
  'workOrderId' | 'gate' | 'statusCode' | 'isOnline' | 'pendingCount' | 'workerNo'
>;

export const blockedReason = (props: CloseBlockInput): string | null => {
  if (props.gate === 'unidentified') return t.blocked.unidentified;
  if (props.gate === 'denied') {
    return t.blocked.denied(messages.workOrderClose.menuPath, messages.terminalProcessMap.menuPath);
  }
  if (props.gate === 'checking') return t.blocked.checking;
  if (props.gate === 'unavailable') return t.blocked.unavailable;
  if (props.statusCode === 'CANCELLED') return t.blocked.cancelled;
  if (!CLOSABLE_STATUSES.includes(props.statusCode)) return t.blocked.status;
  if (!props.isOnline) return t.blocked.offline;
  if (props.pendingCount > 0) return t.blocked.pending(props.pendingCount);
  const unregistered = pendingInputsOf(props.workOrderId).length;
  if (unregistered > 0) return t.blocked.unregisteredInputs(unregistered);
  const unsentInputs = unsentInputCount(props.workOrderId);
  if (unsentInputs > 0) return t.blocked.unsentInputs(unsentInputs);
  if (props.workerNo === null || props.workerNo.trim() === '')
    return messages.popChrome.workerMissing;

  return null;
};

export const WorkOrderCloseAction = (props: WorkOrderCloseActionProps) => {
  const { workOrderId, workOrderNo, workerNo, terminalId, uomLabel } = props;
  const navigate = useNavigate();
  const noteId = useId();
  const [isOpen, setIsOpen] = useState(false);

  if (props.statusCode === 'CLOSED') return null;

  const reason = blockedReason(props);

  return (
    <>
      {reason === null ? (
        <PuButton
          variant={props.variant === 'filled' ? 'primary' : 'default'}
          aria-describedby={props.reasonId}
          onClick={() => setIsOpen(true)}
        >
          {t.button}
        </PuButton>
      ) : props.reasonId !== undefined ? (
        <PuButton
          variant={props.variant === 'filled' ? 'primary' : 'default'}
          disabled
          aria-describedby={props.reasonId}
        >
          {t.button}
        </PuButton>
      ) : (
        <div className="field-cell">
          <PuButton disabled aria-describedby={noteId}>
            {t.button}
          </PuButton>
          <span id={noteId} className="field-note">
            {reason}
          </span>
        </div>
      )}

      {isOpen && (
        <WorkOrderCloseDialog
          workOrderId={workOrderId}
          workOrderNo={workOrderNo}
          workerNo={workerNo}
          terminalId={terminalId}
          uomLabel={uomLabel}
          canInputResult={props.canInputResult === true}
          onCancel={() => setIsOpen(false)}
          onClosed={() => {
            if (props.onClosed !== undefined) {
              props.onClosed();
              return;
            }
            puToast(t.done(workOrderNo));
            void navigate('/pop/work-start');
          }}
        />
      )}
    </>
  );
};
