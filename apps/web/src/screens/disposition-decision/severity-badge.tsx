import { Chip } from '@crefle/web-ui';

import { useInListTable } from '../../patterns/list-table';
import { type StatusWords, statusWord } from '../../patterns/status-words';
import { codeValueLabel } from './disposition-codes';
import type { DispositionLookup } from './lookups';

const TONE: Record<string, 'error' | 'warning' | 'idle'> = {
  CRITICAL: 'error',
  MAJOR: 'warning',
  MINOR: 'idle',
};

export const SEVERITY_WORDS = {
  CRITICAL: 'Critical',
  MAJOR: 'Major',
  MINOR: 'Minor',
} as const satisfies StatusWords;

export const SeverityBadge = ({
  severity,
  code,
}: {
  severity: DispositionLookup;
  code: string;
}) => {
  const inTable = useInListTable();
  const label = codeValueLabel(severity, code);

  return (
    <Chip size="sm" status={TONE[code] ?? 'idle'}>
      {inTable ? statusWord(SEVERITY_WORDS, code, label) : label}
    </Chip>
  );
};
