import { useRef, type ReactNode } from 'react';

import './steady.css';

export const Steady = ({ holds, children }: { holds: boolean; children: ReactNode }) => {
  const settled = useRef(children);
  if (!holds) settled.current = children;

  return (
    <div className="steady" inert={holds}>
      {settled.current}
    </div>
  );
};
