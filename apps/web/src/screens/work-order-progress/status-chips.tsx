import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { DelayState } from './delay';
import { statusTone } from './status-tone';

const t = messages.workOrderProgress.list;

export const StatusChip = ({ statusCode, label }: { statusCode: string; label: string }) => (
  <Chip size="sm" status={statusTone(statusCode)} variant="status">
    {label}
  </Chip>
);

export const DelayChip = ({ delay }: { delay: DelayState }) => {
  if (delay === 'delayed') {
    return (
      <Chip size="sm" status="error" variant="status">
        {t.delayed}
      </Chip>
    );
  }

  return delay === 'unknown' ? (
    <Chip size="sm" status="idle" variant="status">
      {t.delayUnknown}
    </Chip>
  ) : null;
};
