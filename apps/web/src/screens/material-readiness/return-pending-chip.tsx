import type { MaterialReadinessLine } from '@omf-mes/api-client';
import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { formatQty } from '../../patterns/package-qty';

export const ReturnPendingChip = ({ line }: { line: MaterialReadinessLine }) => {
  const qty = line.returnPendingQty ?? 0;
  return line.statusCode === 'SHORT' && qty > 0 ? (
    <Chip size="sm" status="warning">
      {messages.materialReadiness.returnPending(formatQty(qty))}
    </Chip>
  ) : null;
};
