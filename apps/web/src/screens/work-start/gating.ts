import { usePopProcessGate } from '../../patterns/pop-process-gate';

export type StartGateVerdict = 'allowed' | 'denied' | 'unavailable' | 'unidentified' | 'checking';

export interface StartGate {
  verdict: StartGateVerdict;
  retry: () => void;
}

export const useStartGate = (terminalId: number | null, processId: number | null): StartGate => {
  const gate = usePopProcessGate({ terminalId, processId, flag: 'canStartWork' });

  return { verdict: gate.verdict, retry: gate.retry };
};

export const useCanCloseHere = (terminalId: number | null, processId: number | null): boolean =>
  usePopProcessGate({ terminalId, processId, flag: 'canCloseWorkOrder' }).verdict === 'allowed';
