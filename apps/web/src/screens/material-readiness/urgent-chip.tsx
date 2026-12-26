import type { MaterialReadinessWorkOrder } from '@omf-mes/api-client';
import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { isUrgentOrder } from './model';

export const UrgentChip = ({ order }: { order: MaterialReadinessWorkOrder }) =>
  isUrgentOrder(order) ? (
    <Chip size="sm" status="warning">
      {messages.common.urgent}
    </Chip>
  ) : null;
