import { Chip } from '@crefle/web-ui';

import { codeValueLabel } from './disposition-codes';
import type { DispositionLookup } from './lookups';

const TONE: Record<string, 'error' | 'warning' | 'idle'> = {
  CRITICAL: 'error',
  MAJOR: 'warning',
  MINOR: 'idle',
};

export const SeverityBadge = ({
  severity,
  code,
}: {
  severity: DispositionLookup;
  code: string;
}) => (
  <Chip size="sm" status={TONE[code] ?? 'idle'}>
    {codeValueLabel(severity, code)}
  </Chip>
);
