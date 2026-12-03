import { AlertBanner, Button, SkeletonText } from '@crefle/web-ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { runRequest } from '../../../patterns/request';
import { toPlantDateTimeParts } from '../../../patterns/plant-time';
import type { ProductionPlanFact } from '../../production-plan/types';
import type { ReleaseAttempt } from '../release-runner';
import type { OrderWorkOrder } from './queries';
import { AdjustableNativeTable } from './adjustable-table';
import { formatQty } from './process-model';
import { MATERIAL_ISSUE_SHORTAGE_PATH } from './release-step';
import './release-result.css';

interface Props {
  focusedWorkOrderId?: number | null;
  /** 고른 작업지시를 다시 눌러 풀었다 — 첫 작업지시로 되돌리지 않는다. */
  focusCleared?: boolean;
  plans: ProductionPlanFact[];
  workOrders: OrderWorkOrder[];
  pending: boolean;
  failed: boolean;
  attempts: ReleaseAttempt[];
  shortages: string[];
  uomLabelOf: (id: number) => string;
  lineNameOf: (id: number | null) => string;
  statusName: (code: string) => string;
  retrying: boolean;
  onRetry: () => void;
  onEdit: () => void;
}
export const releasePresence = (status: string, releasedAt?: string | null) =>
  releasedAt
    ? '배포됨'
    : ['PLANNED', 'CONFIRMED'].includes(status)
      ? '미배포'
      : status === 'CANCELLED'
        ? '취소'
        : ['RELEASED', 'IN_PROGRESS', 'COMPLETED', 'CLOSED', 'SUSPENDED'].includes(status)
          ? '배포됨'
          : '확인 필요';
const dateTime = (value?: string | null) => {
  if (!value) return '기록 없음';
  const parts = toPlantDateTimeParts(value);
  return parts ? `${parts.date} ${parts.time}` : value;
};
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

/** 연결 문서 한 유형의 묶음. */
interface DocGroup {
  type: string;
  items: { key: string; text: string }[];
}
/** 한 유형의 문서가 이만큼 이상이면 묶음을 접어 둔다. */
const DOC_FOLD_AT = 4;

/**
 * 고른 작업지시에서 카드에 남기는 것 — 배포 실패 · 보류 사유와 연결 문서(자재 출고요청)만.
 * 작업지시 번호 · 공정 · 배포 일시 · 상태 · LOT 은 위 머리와 배포 확인 상세에 이미 있어 두지 않는다(사용자 지시 2026-12-03).
 * 연결 문서는 있을 때만 한 줄로 — 없으면 줄을 두지 않는다.
 */
const SelectedNotes = ({ row, attempt }: { row: OrderWorkOrder; attempt?: ReleaseAttempt }) => {
  const { client } = useApiClient();
  const requests = useQuery({
    queryKey: ['work-orders', 'release-result-requests', row.workOrderId],
    retry: false,
    queryFn: () =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/logistics/material-issue-requests', {
            params: { query: { workOrderId: row.workOrderId, page, size } },
          }),
        ),
      ),
  });
  const docs = requests.data?.items ?? attempt?.materialIssueRequests;
  /* 연결 문서는 유형별로 묶는다(사용자 지시 2026-12-03) — 지금 유형은 자재 출고요청 하나, 늘면 묶음이 늘어난다. */
  const docGroups: DocGroup[] =
    docs === undefined || docs.length === 0
      ? []
      : [
          {
            type: '자재 출고요청',
            items: docs.map((doc) => ({
              key: String(doc.materialIssueRequestId),
              text: [
                doc.issueRequestNo,
                issueStatus(
                  'displayStatus' in doc
                    ? String(doc.displayStatus ?? doc.statusCode)
                    : doc.statusCode,
                ),
                doc.issueWorkDate ?? '작업일 미지정',
              ].join(' '),
            })),
          },
        ];
  return (
    <>
      {attempt && attempt.status !== 'released' && (
        <AlertBanner
          variant="warning"
          title={`${row.workOrderNo} ${attempt.status === 'skipped' ? '배포 보류' : '배포 실패'}`}
        >
          {attempt.reason}
        </AlertBanner>
      )}
      {requests.isError && (
        <AlertBanner variant="warning" title="자재 출고요청 조회 실패">
          {docs ? '배포 응답 기준 정보를 표시합니다.' : '문서 생성 여부를 확인하지 못했습니다.'}
        </AlertBanner>
      )}
      {docGroups.length > 0 && (
        <div className="erp-wo-release-result-docs">
          <span className="erp-wo-release-result-label">연결 문서</span>
          {docGroups.map((group) => {
            const items = (
              <ul>
                {group.items.map((item) => (
                  <li key={item.key}>{item.text}</li>
                ))}
              </ul>
            );
            const title = `${group.type} ${group.items.length}건`;
            /* 문서가 많으면 유형 묶음을 접어 둔다(사용자 지시 2026-12-03 「많아지면 기본은 접기」). */
            return group.items.length >= DOC_FOLD_AT ? (
              <details key={group.type} className="erp-wo-release-result-doc-group">
                <summary>{title}</summary>
                {items}
              </details>
            ) : (
              <div key={group.type} className="erp-wo-release-result-doc-group">
                <span className="erp-wo-release-result-doc-type">{title}</span>
                {items}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
};

export const ReleaseResult = (props: Props) => {
  const retryReasonId = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const [cleared, setCleared] = useState(false);
  const row =
    (props.focusCleared ?? cleared)
      ? undefined
      : (props.workOrders.find(
          (entry) => entry.workOrderId === (props.focusedWorkOrderId ?? selected),
        ) ?? props.workOrders[0]);
  /* 고른 작업지시를 다시 누르면 푼다(목록 공통). */
  const pick = (workOrderId: number) => {
    setCleared(workOrderId === row?.workOrderId);
    setSelected(workOrderId);
  };
  const immediate = props.attempts.length > 0;
  const failures = props.attempts.filter((entry) => entry.status !== 'released');
  const pending = props.workOrders.filter(
    (entry) => releasePresence(entry.statusCode, entry.releasedAt) === '미배포',
  );
  const successes = props.attempts.filter((entry) => entry.status === 'released').length;
  const plans = props.plans.filter((plan) =>
    props.workOrders.some((entry) => entry.productionPlanId === plan.productionPlanId),
  );
  /*
   * 카드는 한 줄 요약 — 제목 · 배포 상태 · 배포된 · 미배포 건수(사용자 지시 2026-12-03 「compact · 상단」). ERP W/O · 품목은 화면 머리에,
   * 작업지시별 값은 배포 확인 상세에 있어 두지 않는다. 그 아래는 실패 사유 · 연결 문서 · 자재 부족 · 다시 배포처럼 여기에만 있는 것.
   */
  return (
    <section className="pane erp-wo-step-pane erp-wo-release-result" aria-label="배포 결과">
      <div className="erp-wo-release-result-bar">
        <h2 className="section-title">{immediate ? '배포 결과' : '배포 완료 내역'}</h2>
        <dl className="erp-wo-release-result-summary" role="status">
          <div>
            <dt>{immediate ? '처리 결과' : '배포 상태'}</dt>
            <dd>
              {props.pending
                ? '조회 중'
                : props.failed
                  ? '조회 실패'
                  : failures.length || pending.length
                    ? '일부 완료'
                    : '완료'}
            </dd>
          </div>
          <div>
            <dt>{immediate ? '배포 성공' : '배포된 작업지시'}</dt>
            <dd>
              {immediate
                ? successes
                : props.workOrders.filter(
                    (entry) => releasePresence(entry.statusCode, entry.releasedAt) === '배포됨',
                  ).length}
              건
            </dd>
          </div>
          <div>
            <dt>{immediate ? '실패 / 보류' : '미배포 작업지시'}</dt>
            <dd>{immediate ? failures.length : pending.length}건</dd>
          </div>
        </dl>
      </div>
      {props.failed && <AlertBanner variant="error" title="작업지시 목록 조회 실패" />}
      {props.pending ? (
        <SkeletonText lines={4} />
      ) : (
        (props.focusedWorkOrderId === undefined ? plans : []).map((plan) => (
          <section key={plan.productionPlanId} className="erp-wo-release-result-plan">
            <h3>생산계획 / {plan.planNo}</h3>
            <table className="erp-release-information-table">
              <tbody>
                <tr>
                  <th scope="row">계획일</th>
                  <td>{plan.planDate}</td>
                </tr>
                <tr>
                  <th scope="row">생산 라인</th>
                  <td>{props.lineNameOf(plan.plannedLineId)}</td>
                </tr>
                <tr>
                  <th scope="row">생산량</th>
                  <td>
                    {formatQty(plan.plannedQty)} {props.uomLabelOf(plan.uomId)}
                  </td>
                </tr>
              </tbody>
            </table>
            <AdjustableNativeTable
              storageKey="omf-mes:release-result:orders"
              labels={[
                '작업지시',
                '공정',
                '지시 수량',
                immediate ? '배포 결과' : '배포 여부',
                '현재 상태',
                '배포 일시',
              ]}
              widths={[220, 170, 120, 120, 130, 170]}
              className="erp-wo-final-table"
            >
              <tbody>
                {props.workOrders
                  .filter((entry) => entry.productionPlanId === plan.productionPlanId)
                  .map((entry) => {
                    const attempt = props.attempts.find(
                      (value) => value.workOrderId === entry.workOrderId,
                    );
                    return (
                      <tr
                        key={entry.workOrderId}
                        className={
                          row?.workOrderId === entry.workOrderId ? 'is-selected' : undefined
                        }
                        onClick={() => pick(entry.workOrderId)}
                      >
                        <td>
                          <button
                            type="button"
                            className="erp-wo-release-result-pick"
                            aria-pressed={row?.workOrderId === entry.workOrderId}
                            onClick={() => pick(entry.workOrderId)}
                          >
                            {entry.workOrderNo}
                          </button>
                        </td>
                        <td>{entry.operationName}</td>
                        <td>
                          {formatQty(entry.orderQty)} {props.uomLabelOf(entry.uomId)}
                        </td>
                        <td>
                          <span className="erp-wo-release-result-status">
                            {attempt
                              ? attempt.status === 'released'
                                ? '성공'
                                : attempt.status === 'failed'
                                  ? '실패'
                                  : '보류'
                              : releasePresence(entry.statusCode, entry.releasedAt)}
                          </span>
                        </td>
                        <td>{props.statusName(entry.statusCode)}</td>
                        <td>{dateTime(entry.releasedAt)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </AdjustableNativeTable>
          </section>
        ))
      )}
      {props.shortages.length > 0 && (
        <AlertBanner
          variant="warning"
          title="배포 완료 / 자재 확인 필요"
          action={
            <Link className="action-link-button" to={MATERIAL_ISSUE_SHORTAGE_PATH}>
              자재 부족분 확인
            </Link>
          }
        >
          <ul>
            {props.shortages.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </AlertBanner>
      )}
      {row && (
        <SelectedNotes
          key={row.workOrderId}
          row={row}
          attempt={props.attempts.find((attempt) => attempt.workOrderId === row.workOrderId)}
        />
      )}
      {(failures.length > 0 || pending.length > 0) && (
        <div className="erp-wo-release-result-actions">
          <Button variant="outlined" onClick={props.onEdit} disabled={props.retrying}>
            4M 배정 확인
          </Button>
          <span id={retryReasonId}>
            {props.retrying
              ? '배포 처리 중입니다.'
              : props.pending
                ? '작업지시를 조회하고 있습니다.'
                : props.failed
                  ? '작업지시 목록을 다시 조회한 뒤 배포하세요.'
                  : ''}
          </span>
          <Button
            aria-describedby={retryReasonId}
            onClick={props.onRetry}
            disabled={props.retrying || props.pending || props.failed}
          >
            {props.retrying ? '배포 중' : '미배포 작업지시 다시 배포'}
          </Button>
        </div>
      )}
    </section>
  );
};
