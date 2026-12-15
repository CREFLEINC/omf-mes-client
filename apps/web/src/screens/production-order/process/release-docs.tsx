import { AlertBanner, SkeletonText } from '@crefle/web-ui';
import type { ApiClient, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { runRequest } from '../../../patterns/request';
import type { ReleaseAttempt } from '../release-runner';
import { CheckRow } from './release-check-row';
import type { SummaryPart } from './release-checks';

export type ReleasedRequests = ReleaseAttempt['materialIssueRequests'];
type ListedRequest = components['schemas']['MaterialIssueRequest'];

interface LinkedDoc {
  id: number;
  no: string;
  warehouse: string | null;
  status: string;
  issueWorkDate: string | null;
}

const MATERIAL_ISSUE_STATUS_PATH = '/production/material-issue-requests';

const DOC_FOLD_AT = 4;

const td = messages.erpWorkOrderFlow.process.release.view.docs;
const tl = messages.erpWorkOrderFlow.process.release;

const issueStatus = (status: string) => td.status[status] ?? status;

const fromList = (doc: ListedRequest): LinkedDoc => ({
  id: doc.materialIssueRequestId,
  no: doc.issueRequestNo,
  warehouse: doc.sourceWarehouseName ?? null,
  status: doc.displayStatus ?? doc.statusCode,
  issueWorkDate: doc.issueWorkDate ?? null,
});

const fromRelease = (doc: NonNullable<ReleasedRequests>[number]): LinkedDoc => ({
  id: doc.materialIssueRequestId,
  no: doc.issueRequestNo,
  warehouse: null,
  status: doc.statusCode,
  issueWorkDate: doc.issueWorkDate ?? null,
});

const requestsQuery = (client: ApiClient['client'], workOrderId: number) => ({
  queryKey: ['work-orders', 'release-result-requests', workOrderId] as const,
  retry: false,
  queryFn: async () =>
    (
      await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/logistics/material-issue-requests', {
            params: { query: { workOrderId, page, size } },
          }),
        ),
      )
    ).items,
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

export const LinkedDocsRow = ({
  workOrderId,
  workOrderNo,
  released,
  open,
  onToggle,
}: {
  workOrderId: number;
  workOrderNo: string;
  released?: ReleasedRequests;
  open: boolean | undefined;
  onToggle: (next: boolean) => void;
}) => {
  const { client } = useApiClient();
  const requests = useQuery(requestsQuery(client, workOrderId));
  const docs = requests.data?.map(fromList) ?? released?.map(fromRelease);
  if (requests.isSuccess && docs?.length === 0) return null;
  const title = td.materialRequestsCount(docs?.length ?? 0);
  const isOpen = open ?? (docs === undefined || docs.length < DOC_FOLD_AT);
  const summary: SummaryPart[] = requests.isPending
    ? [tl.loadingValue]
    : docs === undefined
      ? [td.loadFailed]
      : [[td.materialRequests, tl.count(docs.length)]];
  return (
    <CheckRow
      title={td.title}
      check={undefined}
      summary={summary}
      open={isOpen}
      onToggle={() => onToggle(!isOpen)}
    >
      {requests.isError && (
        <AlertBanner variant="warning" title={td.requestsFailed}>
          {docs ? td.fromResponse : td.notConfirmed}
        </AlertBanner>
      )}
      {requests.isPending ? (
        <SkeletonText lines={2} />
      ) : (
        docs !== undefined &&
        docs.length > 0 && (
          <div className="release-check-docs">
            <table>
              <caption>{title}</caption>
              <thead>
                <tr>
                  {td.columns.map((head) => (
                    <th key={head} scope="col">
                      {head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {docs.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      <Link
                        className="release-check-doc-link"
                        to={`${MATERIAL_ISSUE_STATUS_PATH}?${new URLSearchParams({
                          q: workOrderNo,
                          id: String(doc.id),
                        }).toString()}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {doc.no}
                      </Link>
                    </td>
                    <td>{doc.warehouse ?? '—'}</td>
                    <td>{issueStatus(doc.status)}</td>
                    <td data-align="center">{doc.issueWorkDate ?? tl.unassigned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </CheckRow>
  );
};
