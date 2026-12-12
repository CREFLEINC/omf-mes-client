import { AlertBanner, Button, Chip, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { toPlantDateTimeParts } from '../../../patterns/plant-time';
import type { ProductionPlanFact } from '../../production-plan/types';
import type { ReleaseAttempt } from '../release-runner';
import type { OrderWorkOrder } from './queries';
import { AdjustableNativeTable } from './adjustable-table';
import { formatQty } from './process-model';
import { useLinkedDocTotal } from './release-docs';
import {
  MATERIAL_ISSUE_SHORTAGE_PATH,
  READINESS_KINDS,
  type ReadinessNotice,
} from './release-step';
import './release-result.css';

interface Props {
  focusedWorkOrderId?: number | null;
  focusCleared?: boolean;
  plans: ProductionPlanFact[];
  workOrders: OrderWorkOrder[];
  pending: boolean;
  failed: boolean;
  attempts: ReleaseAttempt[];
  readiness: ReadinessNotice | null;
  uomLabelOf: (id: number) => string;
  lineNameOf: (id: number | null) => string;
  statusName: (code: string) => string;
  retrying: boolean;
  onRetry: () => void;
  onEdit: () => void;
}
const tr = messages.erpWorkOrderFlow.process.release.productionWarehouse.readiness;

export const ReadinessBanner = ({ notice }: { notice: ReadinessNotice }) => {
  const [open, setOpen] = useState(false);
  const tableId = useId();
  const warn = notice.counts.unavailable > 0 || notice.passedWorkOrders > 0;
  return (
    <AlertBanner
      variant={warn ? 'warning' : 'info'}
      title={tr.title}
      action={
        warn ? (
          <Link className="action-link-button" to={MATERIAL_ISSUE_SHORTAGE_PATH}>
            {tr.openShortage}
          </Link>
        ) : undefined
      }
    >
      <ul className="erp-wo-release-readiness-summary">
        {READINESS_KINDS.filter((kind) => notice.counts[kind] > 0).map((kind) => (
          <li key={kind}>{tr.summary[kind](notice.counts[kind])}</li>
        ))}
        {notice.passedWorkOrders > 0 && <li>{tr.passed(notice.passedWorkOrders)}</li>}
      </ul>
      <Button
        variant="text"
        size="sm"
        aria-expanded={open}
        aria-controls={tableId}
        onClick={() => setOpen((prev) => !prev)}
      >
        {open ? tr.hideDetail : tr.showDetail}
      </Button>
      {open && (
        <div className="erp-wo-release-readiness-box" id={tableId}>
          <table className="erp-wo-release-readiness-table" aria-label={tr.tableLabel}>
            <thead>
              <tr>
                <th scope="col">{tr.columns.workOrder}</th>
                <th scope="col">{tr.columns.kind}</th>
                <th scope="col">{tr.columns.itemCode}</th>
                <th scope="col">{tr.columns.itemName}</th>
                <th scope="col">{tr.columns.qty}</th>
                <th scope="col">{tr.columns.readyBy}</th>
              </tr>
            </thead>
            <tbody>
              {notice.rows.map((row) => (
                <tr key={row.key}>
                  <td>{row.workOrderNo}</td>
                  <td data-align="center">{tr.kinds[row.kind]}</td>
                  <td>{row.itemCode}</td>
                  <td>{row.itemName}</td>
                  <td data-align="end">{`${formatQty(row.qty)} ${row.uomCode}`}</td>
                  <td data-align="center">
                    {row.readyByDate === '' ? (
                      ''
                    ) : row.readyByPassed ? (
                      <Chip size="sm" status="warning">
                        {tr.passedChip(row.readyByDate.slice(5))}
                      </Chip>
                    ) : (
                      row.readyByDate.slice(5)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AlertBanner>
  );
};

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
const SelectedNotes = ({ row, attempt }: { row: OrderWorkOrder; attempt?: ReleaseAttempt }) =>
  attempt && attempt.status !== 'released' ? (
    <AlertBanner
      variant="warning"
      title={`${row.workOrderNo} ${attempt.status === 'skipped' ? '배포 보류' : '배포 실패'}`}
    >
      {attempt.reason}
    </AlertBanner>
  ) : null;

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
  const docs = useLinkedDocTotal(props.workOrders.map((entry) => entry.workOrderId));
  const plans = props.plans.filter((plan) =>
    props.workOrders.some((entry) => entry.productionPlanId === plan.productionPlanId),
  );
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
          <div>
            <dt>자재 출고요청</dt>
            <dd>
              {props.pending || docs.pending
                ? '조회 중'
                : docs.failed
                  ? '조회 실패'
                  : `${docs.total}건`}
            </dd>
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
                        <td data-align="end">
                          {formatQty(entry.orderQty)} {props.uomLabelOf(entry.uomId)}
                        </td>
                        <td data-align="center">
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
                        <td data-align="center">{props.statusName(entry.statusCode)}</td>
                        <td data-align="center">{dateTime(entry.releasedAt)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </AdjustableNativeTable>
          </section>
        ))
      )}
      {props.readiness !== null && <ReadinessBanner notice={props.readiness} />}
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
