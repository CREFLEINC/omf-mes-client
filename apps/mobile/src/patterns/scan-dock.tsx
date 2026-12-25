import { createContext, useContext } from 'react';

const ScanDockContext = createContext<HTMLElement | null | undefined>(undefined);

export const ScanDockProvider = ScanDockContext.Provider;

export const useScanDock = (): HTMLElement | null | undefined => useContext(ScanDockContext);
