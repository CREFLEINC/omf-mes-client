import { usePopProcessGate } from '../../patterns/pop-process-gate';

export type FlowGateVerdict = 'allowed' | 'denied' | 'unavailable' | 'unidentified' | 'checking';

export interface FlowGates {
  input: FlowGateVerdict;
  print: FlowGateVerdict;
  complete: FlowGateVerdict;
  close: FlowGateVerdict;
  retry: () => void;
}

export const useFlowGates = (terminalId: number | null, processId: number | null): FlowGates => {
  const input = usePopProcessGate({ terminalId, processId, flag: 'canInputResult' });
  const print = usePopProcessGate({ terminalId, processId, flag: 'canPrintLabel' });
  const complete = usePopProcessGate({ terminalId, processId, flag: 'canCompleteWork' });
  const close = usePopProcessGate({ terminalId, processId, flag: 'canCloseWorkOrder' });

  return {
    input: input.verdict,
    print: print.verdict,
    complete: complete.verdict,
    close: close.verdict,
    retry: input.retry,
  };
};
