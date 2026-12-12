import { createContext, useContext } from 'react';

export const InListTableContext = createContext(false);

export const useInListTable = (): boolean => useContext(InListTableContext);
