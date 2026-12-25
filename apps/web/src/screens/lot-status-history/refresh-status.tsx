import { IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.lotStatusHistory.current.summary;

interface RefreshStatusProps {
  updatedAt: number;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export const RefreshStatus = ({ updatedAt, isRefreshing, onRefresh }: RefreshStatusProps) => {
  const noteId = useId();
  const at = updatedAt > 0 ? formatPlantDateTime(new Date(updatedAt).toISOString()) : null;

  return (
    <div className="lot-status-refresh">
      <IconButton
        icon="refresh"
        className="stock-status-refresh-button is-plain"
        aria-label={t.refresh}
        title={t.refresh}
        onClick={onRefresh}
        disabled={isRefreshing}
        aria-busy={isRefreshing}
        aria-describedby={at === null ? undefined : noteId}
      />
      {at !== null && (
        <p id={noteId} className="lot-status-refresh-status">
          {t.lastUpdated(at)}
        </p>
      )}
    </div>
  );
};
