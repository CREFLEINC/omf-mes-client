import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const PopTopStatusTarget = createContext<HTMLElement | null | undefined>(undefined);

export const PopTopStatus = ({ children }: { children: ReactNode }): ReactNode => {
  const target = useContext(PopTopStatusTarget);

  if (target === undefined) return <>{children}</>;
  if (target === null) return null;

  return createPortal(children, target);
};

export const PopTopPrinterTarget = createContext<HTMLElement | null | undefined>(undefined);

export const PopTopPrinter = ({ children }: { children: ReactNode }): ReactNode => {
  const target = useContext(PopTopPrinterTarget);

  if (target === undefined) return <>{children}</>;
  if (target === null) return null;

  return createPortal(children, target);
};
