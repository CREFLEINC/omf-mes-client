import type { ReactNode } from 'react';

import { CutHint } from '../../../patterns/cut-hint';
import { useItemText } from '../../../patterns/item-text';

const EMPTY = '—';

export const PlanHint = ({
  code,
  quantity,
  unit,
  className = 'erp-wo-plan-hint',
  children,
}: {
  code: string;
  quantity: string;
  unit: string;
  className?: string;
  children: ReactNode;
}) => {
  const item = useItemText({ itemCode: code });
  const spec = item === undefined ? '' : (item.spec ?? EMPTY);
  return (
    <CutHint
      className={className}
      text={[code, spec, `${quantity} ${unit}`.trim()].join('\n')}
      always
    >
      {children}
    </CutHint>
  );
};
