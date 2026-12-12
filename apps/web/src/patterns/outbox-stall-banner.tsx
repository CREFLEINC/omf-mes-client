import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

export const OutboxStallBanner = ({ onRetry }: { onRetry: () => void }) => (
  <div className="banner-slot">
    <AlertBanner variant="error" title={messages.common.connection.stalledTitle}>
      <p>{messages.common.connection.stalledBody}</p>
      <Button variant="outlined" size="2xl" onClick={onRetry}>
        {messages.common.connection.stalledRetry}
      </Button>
    </AlertBanner>
  </div>
);
