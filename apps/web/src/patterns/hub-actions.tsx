import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const HUB_ACTIONS_ID = 'hub-actions';

export const useHubActionsTarget = (): HTMLElement | null => {
  const [target, setTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setTarget(document.getElementById(HUB_ACTIONS_ID));
  }, []);

  return target;
};

export const HubActions = ({ target, children }: { target: HTMLElement; children: ReactNode }) =>
  createPortal(children, target);
