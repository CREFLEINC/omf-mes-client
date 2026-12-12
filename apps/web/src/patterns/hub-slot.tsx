import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { HUB_ACTIONS_ID } from './hub-actions';

const findTarget = (): HTMLElement | null =>
  typeof document === 'undefined' ? null : document.getElementById(HUB_ACTIONS_ID);

export interface HubSlotProps {
  className: string;
  children: ReactNode;
}

export const HubSlot = ({ className, children }: HubSlotProps) => {
  const [target, setTarget] = useState<HTMLElement | null>(findTarget);

  useEffect(() => {
    setTarget(findTarget());
  }, []);

  const box = <div className={className}>{children}</div>;

  return target === null ? box : createPortal(box, target);
};
