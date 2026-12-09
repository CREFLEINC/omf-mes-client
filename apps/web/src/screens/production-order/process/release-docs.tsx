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

/** 배포 응답에 실려 온 출고 요청 — 목록 조회가 실패했을 때 대신 보인다. */
export type ReleasedRequests = ReleaseAttempt['materialIssueRequests'];
type ListedRequest = components['schemas']['MaterialIssueRequest'];

/** 연결 문서 한 건 — 목록 조회와 배포 응답이 같은 모양으로 그려지게 맞춘다. */
interface LinkedDoc {
  id: number;
  no: string;
  warehouse: string | null;
  status: string;
  issueWorkDate: string | null;
}

/** 「출고 요청」 탭(W-02-11 목록) — 그 작업지시의 요청을 걸러 열고 이 요청을 고른다. */
const MATERIAL_ISSUE_STATUS_PATH = '/production/material-issue-requests';

/** 문서가 이만큼 이상이면 「연결 문서」 줄을 접어 둔다(사용자 지시 2026-12-03 「많아지면 기본은 접기」). */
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

/** 작업지시 하나의 출고 요청(끝까지). 카드의 전체 건수와 상세의 「연결 문서」 줄이 같은 캐시를 쓴다. */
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

/** 배포 완료 내역 카드의 「자재 출고요청 N건」 — 이 ERP W/O 의 작업지시 전체 합. */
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

/**
 * 배포 확인 상세의 「연결 문서」 줄 — 고른 작업지시의 자재 출고요청(사용자 지시 2026-12-04 「W/O 별은 오른쪽 상세로」).
 * 문서가 없으면 줄을 두지 않는다. `open` 이 없으면 문서가 적을 때 펼친다.
 */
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
