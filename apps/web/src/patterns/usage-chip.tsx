import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useInListTable } from './list-table/in-list-table';

const t = messages.common.usage;

export const UsageChip = ({
  isActive,
  localized = false,
}: {
  isActive: boolean;
  localized?: boolean;
}) => {
  const inTable = useInListTable();
  const label =
    inTable && !localized ? (isActive ? 'On' : 'Off') : isActive ? t.active : t.inactive;

  return (
    <Chip variant="status" size="sm" status={isActive ? 'success' : 'idle'}>
      {label}
    </Chip>
  );
};

export const UsageName = ({ isActive, children }: { isActive: boolean; children: ReactNode }) => (
  <span className="usage-name">
    <span className="usage-name-text" title={typeof children === 'string' ? children : undefined}>
      {children}
    </span>
    {!isActive && <UsageChip isActive={false} />}
  </span>
);
