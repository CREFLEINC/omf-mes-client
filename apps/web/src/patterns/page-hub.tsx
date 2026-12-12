import { createContext, useContext } from 'react';

export interface PageHub {
  title: string;
}

export const PageHubContext = createContext<PageHub | null>(null);

export const usePageHub = (): PageHub | null => useContext(PageHubContext);
