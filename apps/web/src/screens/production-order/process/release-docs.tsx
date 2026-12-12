import { AlertBanner, SkeletonText } from '@crefle/web-ui';
import type { ApiClient, components } from '@omf-mes/api-client';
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

const issueStatus = (status: string) =>
  ({
    WAITING: '대기',
    RELEASED: '배포',
    IN_PROGRESS: '진행',
    DONE: '완료',
    CANCELLED: '취소',
    REGISTERED: '등록',
    POSTED: '전기 완료',
    CANCEL_REQUESTED: '취소 요청',
  })[status] ?? status;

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
  const title = `자재 출고요청 ${docs?.length ?? 0}건`;
  const isOpen = open ?? (docs === undefined || docs.length < DOC_FOLD_AT);
  const summary: SummaryPart[] = requests.isPending
    ? ['조회 중']
    : docs === undefined
      ? ['조회 실패']
      : [['자재 출고요청', `${docs.length}건`]];
  return (
    <CheckRow
      title="연결 문서"
      check={undefined}
      summary={summary}
      open={isOpen}
      onToggle={() => onToggle(!isOpen)}
    >
      {requests.isError && (
        <AlertBanner variant="warning" title="자재 출고요청 조회 실패">
          {docs ? '배포 응답 기준 정보를 표시합니다.' : '문서 생성 여부를 확인하지 못했습니다.'}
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
                  {['요청번호', '출발 생산 창고', '상태', '출고 예정일'].map((head) => (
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
                    <td data-align="center">{issueStatus(doc.status)}</td>
                    <td data-align="center">{doc.issueWorkDate ?? '미지정'}</td>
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
