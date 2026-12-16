import { usePopProcessGate } from '../../patterns/pop-process-gate';
import { PRODUCTION_TAB_PATHS } from '../../patterns/pop-production-tabs';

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

export interface WorkStep {
  path: string;
  canEnter: boolean;
}

export const useWorkStep = (terminalId: number | null, processId: number | null): WorkStep => {
  const result = usePopProcessGate({ terminalId, processId, flag: 'canInputResult' }).verdict;
  const input = usePopProcessGate({ terminalId, processId, flag: 'canInputMaterial' }).verdict;

  return {
    path:
      result === 'denied' && input === 'allowed'
        ? PRODUCTION_TAB_PATHS.input
        : PRODUCTION_TAB_PATHS.result,
    canEnter: result === 'allowed' || input === 'allowed',
  };
};
