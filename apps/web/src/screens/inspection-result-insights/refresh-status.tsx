import { IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';

const t = messages.inspectionResultInsights.overview;
const KEY = ['inspection-result-insights'] as const;

export const RefreshStatus = () => {
  const queryClient = useQueryClient();
  const isRefreshing = useIsFetching({ queryKey: KEY }) > 0;

  return (
    <div className="inspection-results-refresh">
      <IconButton
        icon="refresh"
        className="inspection-results-refresh-button"
        aria-label={t.refresh}
        title={t.refresh}
        aria-busy={isRefreshing}
        disabled={isRefreshing}
        onClick={() => void queryClient.refetchQueries({ queryKey: KEY, type: 'active' })}
      />
    </div>
  );
};
