import { getWorkOrderIssueRequests, type ApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';

const MATERIAL_ISSUE_STATUS_PATH = '/production/material-issue-requests';

const td = messages.erpWorkOrderFlow.process.release.view.docs;
const tl = messages.erpWorkOrderFlow.process.release;

const requestsQuery = (client: ApiClient['client'], workOrderId: number) => ({
  queryKey: ['work-orders', 'release-result-requests', workOrderId] as const,
  retry: false,
  queryFn: () => runRequest(() => getWorkOrderIssueRequests(client, workOrderId)),
});

export const useLinkedDocTotal = (
  workOrderIds: readonly number[],
): { pending: boolean; failed: boolean; total: number } => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: workOrderIds.map((workOrderId) => requestsQuery(client, workOrderId)),
  });
  return {
    pending: results.some((result) => result.isPending),
    failed: results.some((result) => result.isError),
    total: results.reduce((sum, result) => sum + (result.data?.length ?? 0), 0),
  };
};

export const LinkedDocsCell = ({
  workOrderId,
  workOrderNo,
}: {
  workOrderId: number;
  workOrderNo: string;
}) => {
  const { client } = useApiClient();
  const requests = useQuery(requestsQuery(client, workOrderId));
  if (requests.isPending) return tl.loadingValue;
  if (requests.isError) return td.loadFailed;
  if (requests.data.length === 0) return tl.checks.none;
  const counts = new Map<string, number>();
  for (const doc of requests.data) {
    const status = doc.displayStatus ?? doc.statusCode;
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return (
    <Link
      className="release-check-doc-link"
      to={`${MATERIAL_ISSUE_STATUS_PATH}?${new URLSearchParams({ q: workOrderNo }).toString()}`}
      target="_blank"
      rel="noreferrer"
    >
      {[...counts]
        .map(([status, count]) => `${td.status[status] ?? status} ${String(count)}`)
        .join(', ')}
    </Link>
  );
};
