import { createContext, useContext } from 'react';
import { useNavigate } from 'react-router';

const LeaveGuardContext = createContext<((href: string) => void) | null>(null);

export const LeaveGuardProvider = LeaveGuardContext.Provider;

export const useLeaveFor = (): ((href: string) => void) => {
  const guarded = useContext(LeaveGuardContext);
  const navigate = useNavigate();
  return guarded ?? ((href) => void navigate(href));
};
