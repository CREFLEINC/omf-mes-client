import { EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.shipmentRequestCreate;

export const EmptyFormPlaceholder = () => (
  <EmptyState size="sm" title={t.empty.noTargetTitle} description={t.empty.noTargetDescription} />
);
