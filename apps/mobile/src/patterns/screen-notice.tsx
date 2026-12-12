import { AlertBanner } from '@crefle/web-ui';
import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import './screen-notice.css';

const ScreenNoticeSlotContext = createContext<HTMLElement | null>(null);

export const ScreenNoticeSlotProvider = ScreenNoticeSlotContext.Provider;

export interface ScreenNoticeProps {
  title: string;
  variant?: 'warning' | 'error' | 'info';
  children?: ReactNode;
}

export const ScreenNotice = ({ title, variant = 'warning', children }: ScreenNoticeProps) => {
  const slot = useContext(ScreenNoticeSlotContext);
  const notice = (
    <AlertBanner className="screen-notice" variant={variant} title={title}>
      {children}
    </AlertBanner>
  );

  return slot === null ? notice : createPortal(notice, slot);
};
