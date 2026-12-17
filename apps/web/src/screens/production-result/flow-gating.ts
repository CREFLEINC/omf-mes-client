import { usePopProcessGate } from '../../patterns/pop-process-gate';

export type FlowGateVerdict = 'allowed' | 'denied' | 'unavailable' | 'unidentified' | 'checking';

export interface FlowGates {
  input: FlowGateVerdict;
  print: FlowGateVerdict;
  complete: FlowGateVerdict;
  close: FlowGateVerdict;
  material: FlowGateVerdict;
  retry: () => void;
}

export const useFlowGates = (terminalId: number | null, processId: number | null): FlowGates => {
  const input = usePopProcessGate({ terminalId, processId, flag: 'canInputResult' });
  const print = usePopProcessGate({ terminalId, processId, flag: 'canPrintLabel' });
  const complete = usePopProcessGate({ terminalId, processId, flag: 'canCompleteWork' });
  const close = usePopProcessGate({ terminalId, processId, flag: 'canCloseWorkOrder' });
  const material = usePopProcessGate({ terminalId, processId, flag: 'canInputMaterial' });

  return {
    input: input.verdict,
    print: print.verdict,
    complete: complete.verdict,
    close: close.verdict,
    material: material.verdict,
    retry: input.retry,
  };
};
