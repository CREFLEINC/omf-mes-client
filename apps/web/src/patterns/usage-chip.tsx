import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.common.usage;

export const UsageChip = ({ isActive }: { isActive: boolean }) => (
  <Chip variant="status" size="sm" status={isActive ? 'success' : 'idle'}>
    {isActive ? t.active : t.inactive}
  </Chip>
);

export const UsageName = ({ isActive, children }: { isActive: boolean; children: ReactNode }) => (
  <span className="usage-name">
    <span className="usage-name-text" title={typeof children === 'string' ? children : undefined}>
      {children}
    </span>
    {!isActive && <UsageChip isActive={false} />}
  </span>
);
