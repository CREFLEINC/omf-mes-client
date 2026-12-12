import { Button, Icon } from '@crefle/web-ui';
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
      {at !== null && (
        <p id={noteId} className="lot-status-refresh-status">
          {t.lastUpdated(at)}
        </p>
      )}
      <Button
        variant="outlined"
        className="lot-status-refresh-button"
        leadingIcon={<Icon name="refresh" size={18} />}
        onClick={onRefresh}
        disabled={isRefreshing}
        loading={isRefreshing}
        aria-describedby={at === null ? undefined : noteId}
      >
        {t.refresh}
      </Button>
    </div>
  );
};
