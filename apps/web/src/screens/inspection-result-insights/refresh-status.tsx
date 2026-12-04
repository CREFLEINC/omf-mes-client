import { IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';

const t = messages.inspectionResultInsights.overview;
const KEY = ['inspection-result-insights'] as const;

/**
 * 갱신 아이콘 — 「마지막 갱신 …」 글자는 걷었고 단추는 아이콘만 남겼다(사용자 지시 2026-12-05). 자동 갱신은 없다.
 * 누르면 이 화면이 지금 띄운 조회(요약 · 추이 · 분포 · 목록 · 판정 칩 건수)를 모두 다시 부른다.
 */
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
