import { AlertBanner, Button, Chip, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { ItemSpec } from '../../../patterns/item-spec';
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
import {
  materialReadinessPath,
  materialRequestPath,
  useReleaseMaterialRequests,
} from './release-material-requests';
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
  plantId: number | null;
  uomLabelOf: (id: number) => string;
  lineNameOf: (id: number | null) => string;
  statusName: (code: string) => string;
  retrying: boolean;
  onRetry: () => void;
  onEdit: () => void;
}
const tr = messages.erpWorkOrderFlow.process.release.productionWarehouse.readiness;
const tp = messages.erpWorkOrderFlow.process.release;
const tx = messages.erpWorkOrderFlow.process.release.result;
const tcount = messages.erpWorkOrderFlow.process.release.count;

export const ReadinessBanner = ({
  notice,
  plantId,
}: {
  notice: ReadinessNotice;
  plantId: number | null;
}) => {
  const [open, setOpen] = useState(false);
  const tableId = useId();
  const { state, requests, missingCount } = useReleaseMaterialRequests(
    plantId,
    notice.releasedWorkOrderIds,
    notice.shortWorkOrderIds,
  );
  const short = notice.counts.unavailable > 0 || notice.passedWorkOrders > 0;
  const unsure = state === 'failed' || missingCount > 0;
  if (notice.rows.length === 0 && requests.length === 0) return null;
  return (
    <AlertBanner
      variant={short || unsure ? 'warning' : 'info'}
      title={tr.title}
      action={
        short || unsure || requests.length > 0 ? (
          <>
            {requests.length > 0 && (
              <Link className="action-link-button" to={materialRequestPath(plantId, requests)}>
                {tr.openRequests}
              </Link>
            )}
            {unsure && (
              <Link className="action-link-button" to={materialReadinessPath(plantId)}>
                {tr.openReadiness}
              </Link>
            )}
            {short && (
              <Link className="action-link-button" to={MATERIAL_ISSUE_SHORTAGE_PATH}>
                {tr.openShortage}
              </Link>
            )}
          </>
        ) : undefined
      }
    >
      <ul className="erp-wo-release-readiness-summary">
        {READINESS_KINDS.filter((kind) => notice.counts[kind] > 0).map((kind) => (
          <li key={kind}>{tr.summary[kind](notice.counts[kind])}</li>
        ))}
        {state === 'pending' && <li>{tr.requests.checking}</li>}
        {state === 'failed' && <li>{tr.requests.failed}</li>}
        {requests.length > 0 && <li>{tr.requests.sent(requests.length)}</li>}
        {missingCount > 0 && <li>{tr.requests.missing(missingCount)}</li>}
        {notice.passedWorkOrders > 0 && <li>{tr.passed(notice.passedWorkOrders)}</li>}
      </ul>
      {notice.rows.length > 0 && (
        <Button
          variant="text"
          size="sm"
          aria-expanded={open}
          aria-controls={tableId}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? tr.hideDetail : tr.showDetail}
        </Button>
      )}
      {open && (
        <div className="erp-wo-release-readiness-box" id={tableId}>
          <table className="erp-wo-release-readiness-table" aria-label={tr.tableLabel}>
            <thead>
              <tr>
                <th scope="col">{tr.columns.workOrder}</th>
                <th scope="col">{tr.columns.kind}</th>
                <th scope="col">{tr.columns.itemCode}</th>
                <th scope="col">{tr.columns.itemName}</th>
                <th scope="col">{messages.common.itemSpec}</th>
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
                  <td>
                    <ItemSpec of={{ itemCode: row.itemCode }} />
                  </td>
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

type Presence = 'released' | 'unreleased' | 'cancelled' | 'unknown';

export const releasePresence = (status: string, releasedAt?: string | null): Presence =>
  releasedAt
    ? 'released'
    : ['PLANNED', 'CONFIRMED'].includes(status)
      ? 'unreleased'
      : status === 'CANCELLED'
        ? 'cancelled'
        : ['RELEASED', 'IN_PROGRESS', 'COMPLETED', 'CLOSED', 'SUSPENDED'].includes(status)
          ? 'released'
          : 'unknown';

export const isReleasedWorkOrder = (work: {
  statusCode: string;
  releasedAt?: string | null;
}): boolean =>
  work.statusCode !== 'CANCELLED' &&
  releasePresence(work.statusCode, work.releasedAt) === 'released';

const dateTime = (value?: string | null) => {
  if (!value) return tx.noRecord;
  const parts = toPlantDateTimeParts(value);
  return parts ? `${parts.date} ${parts.time}` : value;
};
const SelectedNotes = ({ row, attempt }: { row: OrderWorkOrder; attempt?: ReleaseAttempt }) =>
  attempt && attempt.status !== 'released' ? (
    <AlertBanner
      variant="warning"
      title={
        attempt.status === 'skipped'
          ? tx.noteSkipped(row.workOrderNo)
          : tx.noteFailed(row.workOrderNo)
      }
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
    (entry) => releasePresence(entry.statusCode, entry.releasedAt) === 'unreleased',
  );
  const successes = props.attempts.filter((entry) => entry.status === 'released').length;
  const docs = useLinkedDocTotal(props.workOrders.map((entry) => entry.workOrderId));
  const plans = props.plans.filter((plan) =>
    props.workOrders.some((entry) => entry.productionPlanId === plan.productionPlanId),
  );
  return (
    <section className="pane erp-wo-step-pane erp-wo-release-result" aria-label={tx.titleNow}>
      <div className="erp-wo-release-result-bar view-tools-row">
        <h2 className="section-title">{immediate ? tx.titleNow : tx.titleDone}</h2>
        <dl className="erp-wo-release-result-summary" role="status">
          <div>
            <dt>{immediate ? tx.outcome : tx.status}</dt>
            <dd>
              {props.pending
                ? tx.loading
                : props.failed
                  ? tx.loadFailed
                  : failures.length || pending.length
                    ? tx.partial
                    : tx.done}
            </dd>
          </div>
          <div>
            <dt>{immediate ? tx.succeeded : tx.released}</dt>
            <dd>
              {tcount(
                immediate
                  ? successes
                  : props.workOrders.filter(
                      (entry) => releasePresence(entry.statusCode, entry.releasedAt) === 'released',
                    ).length,
              )}
            </dd>
          </div>
          <div>
            <dt>{immediate ? tx.failedOrHeld : tx.unreleased}</dt>
            <dd>{tcount(immediate ? failures.length : pending.length)}</dd>
          </div>
          <div>
            <dt>{tx.materialRequests}</dt>
            <dd>
              {props.pending || docs.pending
                ? tx.loading
                : docs.failed
                  ? tx.loadFailed
                  : tcount(docs.total)}
            </dd>
          </div>
        </dl>
      </div>
      {props.failed && <AlertBanner variant="error" title={tx.listFailed} />}
      {props.pending ? (
        <SkeletonText lines={4} />
      ) : (
        (props.focusedWorkOrderId === undefined ? plans : []).map((plan) => (
          <section key={plan.productionPlanId} className="erp-wo-release-result-plan">
            <h3>{tx.planHeading(plan.planNo)}</h3>
            <table className="erp-release-information-table">
              <tbody>
                <tr>
                  <th scope="row">{tp.planDate}</th>
                  <td>{plan.planDate}</td>
                </tr>
                <tr>
                  <th scope="row">{tp.line}</th>
                  <td>{props.lineNameOf(plan.plannedLineId)}</td>
                </tr>
                <tr>
                  <th scope="row">{tp.plannedQty}</th>
                  <td>
                    {formatQty(plan.plannedQty)} {props.uomLabelOf(plan.uomId)}
                  </td>
                </tr>
              </tbody>
            </table>
            <AdjustableNativeTable
              storageKey="omf-mes:release-result:orders"
              labels={[
                tx.columns.workOrder,
                tx.columns.operation,
                tx.columns.orderQty,
                immediate ? tx.columns.result : tx.columns.presence,
                tx.columns.status,
                tx.columns.releasedAt,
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
                        <td>
                          <span className="erp-wo-release-result-status">
                            {attempt
                              ? attempt.status === 'released'
                                ? tx.attempt.released
                                : attempt.status === 'failed'
                                  ? tx.attempt.failed
                                  : tx.attempt.skipped
                              : tx.presence[releasePresence(entry.statusCode, entry.releasedAt)]}
                          </span>
                        </td>
                        <td>{props.statusName(entry.statusCode)}</td>
                        <td data-align="center">{dateTime(entry.releasedAt)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </AdjustableNativeTable>
          </section>
        ))
      )}
      {props.readiness !== null && (
        <ReadinessBanner notice={props.readiness} plantId={props.plantId} />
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
            {tx.edit}
          </Button>
          <span id={retryReasonId}>
            {props.retrying
              ? tx.releasing
              : props.pending
                ? tx.loadingOrders
                : props.failed
                  ? tx.reloadFirst
                  : ''}
          </span>
          <Button
            aria-describedby={retryReasonId}
            onClick={props.onRetry}
            disabled={props.retrying || props.pending || props.failed}
          >
            {props.retrying ? tx.retrying : tx.retry}
          </Button>
        </div>
      )}
    </section>
  );
};
