import { IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.lotStatusHistory.current.summary;

interface RefreshStatusProps {
  isRefreshing: boolean;
  onRefresh: () => void;
}

export const RefreshStatus = ({ isRefreshing, onRefresh }: RefreshStatusProps) => (
  <div className="lot-status-refresh">
    <IconButton
      icon="refresh"
      className="stock-status-refresh-button is-plain"
      aria-label={t.refresh}
      title={t.refresh}
      onClick={onRefresh}
      disabled={isRefreshing}
      aria-busy={isRefreshing}
    />
  </div>
);
