import {
  AlertBanner,
  Button,
  Chip,
  Dialog,
  EmptyState,
  Skeleton,
  Tabs,
  useToast,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { DetailHead } from '../../patterns/detail-head';
import { InfoTip } from '../../patterns/info-tip';
import { ItemSpec } from '../../patterns/item-spec';
import { localName } from '../../patterns/master-name';
import { SaveErrorBanner } from '../../patterns/master';
import { QtyWithPackageFit } from '../../patterns/package-fit-tip';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import type { ApiError, DemandWorkOrder } from '@omf-mes/api-client';
import type {
  ReplenishmentArrival,
  ReplenishmentGoodsIssue,
  ReplenishmentSettings,
} from './api-types';
import { CloseDialog } from './close-dialog';
import type { ArrivalFilters } from './filters';
import { useCancelRequest, useCloseRemaining } from './mutations';
import { useArrivalList, useCloseReasons, useDetail, useHistory } from './queries';
import { ReceiveDialog } from './receive-dialog';
import { StatusChips } from './request-list';
import {
  demandDayOf,
  detailAction,
  formatDay,
  formatQty,
  hasErrorCode,
  lineClosedQty,
  packageFitDetailOf,
  pickedNotIssued,
  plantMinute,
  productionWarehouseText,
  qtyWithUom,
  type ReplenishmentRequestView,
} from './types';

const t = messages.productionWarehouseReplenishment;
const td = t.detail;

type DetailTab = 'lines' | 'issues' | 'workOrders' | 'history';

const lineText = (line: NonNullable<DemandWorkOrder['productionLine']>): string =>
  `${line.lineCode} ${localName(line.lineName, line.nameVi)}`;

type DialogState = 'cancel' | 'close' | null;

export const ELAPSED_WARN_DAYS = 3;

const ARRIVAL_PAGE_SIZE = 100;

const writeErrorText = (error: ApiError): string | null => {
  if (hasErrorCode(error, 'VERSION_CONFLICT') || error.kind === 'conflict') {
    return t.errors.versionConflict;
  }
  if (hasErrorCode(error, 'PICKED_NOT_ISSUED')) return t.errors.pickedFirst;
  if (error.kind === 'stateLocked') return t.errors.stateLocked;
  return null;
};

const isPartlyReceived = (issue: ReplenishmentGoodsIssue): boolean =>
  issue.partiallyReceived === true;

const dayBefore = (date: string): string => {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
};

const useRequestArrivals = (
  plantId: number,
  request: ReplenishmentRequestView | undefined,
): { byId: Map<number, ReplenishmentArrival>; refetch: () => void } => {
  const issues = request?.goodsIssues ?? [];
  const pending = issues.filter((issue) => !issue.received);
  const partial = issues.filter(isPartlyReceived);
  const filtersOf = (list: readonly ReplenishmentGoodsIssue[]): ArrivalFilters => {
    const earliest = list
      .map((issue) => toPlantDateTimeParts(issue.issuedAt)?.date ?? '')
      .filter((date) => date !== '')
      .sort()[0];
    return {
      warehouse: request === undefined ? '' : String(request.productionWarehouseId),
      from: earliest === undefined ? '' : dayBefore(earliest),
      to: '',
    };
  };
  const waitingArrivals = useArrivalList(
    plantId,
    filtersOf(pending),
    1,
    ARRIVAL_PAGE_SIZE,
    pending.length > 0,
  );
  const partialArrivals = useArrivalList(
    plantId,
    { ...filtersOf(partial), partial: true },
    1,
    ARRIVAL_PAGE_SIZE,
    partial.length > 0,
  );
  return {
    byId: new Map(
      [...(waitingArrivals.data?.items ?? []), ...(partialArrivals.data?.items ?? [])].map(
        (row) => [row.goodsIssueId, row],
      ),
    ),
    refetch: () => {
      if (pending.length > 0) void waitingArrivals.refetch();
      if (partial.length > 0) void partialArrivals.refetch();
    },
  };
};

export interface DetailPaneProps {
  plantId: number;
  requestId: number | null;
  productionWarehouses: ReplenishmentSettings['warehouses'];
}

export const DetailPane = ({ plantId, requestId, productionWarehouses }: DetailPaneProps) => {
  if (requestId === null) return <EmptyState size="sm" title={td.pickTitle} />;
  return (
    <DetailBody
      key={requestId}
      plantId={plantId}
      requestId={requestId}
      productionWarehouses={productionWarehouses}
    />
  );
};

const DetailBody = ({
  plantId,
  requestId,
  productionWarehouses,
}: {
  plantId: number;
  requestId: number;
  productionWarehouses: ReplenishmentSettings['warehouses'];
}) => {
  const toast = useToast();
  const lockId = useId();
  const detail = useDetail(requestId);
  const history = useHistory(requestId);
  const reasons = useCloseReasons();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [receiving, setReceiving] = useState<{
    arrival: ReplenishmentArrival;
    remainder: boolean;
  } | null>(null);
  const [pickedTab, setPickedTab] = useState<{ requestId: number; tab: DetailTab } | null>(null);
  const tab: DetailTab = pickedTab?.requestId === requestId ? pickedTab.tab : 'lines';
  const request = detail.data?.request;
  const arrivals = useRequestArrivals(plantId, request);

  const cancel = useCancelRequest(requestId, (saved) => {
    setDialog(null);
    toast.show({
      variant: 'success',
      description: t.toast.cancelled(saved.materialIssueRequest.issueRequestNo),
    });
  });
  const close = useCloseRemaining(requestId, (saved) => {
    setDialog(null);
    toast.show({ variant: 'success', description: t.toast.closed(saved.issueRequestNo) });
  });

  const reload = (): void => {
    cancel.reset();
    close.reset();
    void detail.refetch();
    void history.refetch();
    arrivals.refetch();
  };

  if (detail.isError) {
    const error = toApiError(detail.error);
    if (error.kind === 'http' && error.status === 404) {
      return <AlertBanner variant="error">{td.notFound}</AlertBanner>;
    }
    return (
      <AlertBanner
        variant="error"
        title={td.loadFailed}
        action={
          <Button variant="outlined" size="sm" onClick={() => void detail.refetch()}>
            {messages.common.retry}
          </Button>
        }
      >
        {messages.httpError.description}
      </AlertBanner>
    );
  }
  if (detail.data === undefined || request === undefined) {
    return <Skeleton variant="rect" height="20rem" />;
  }

  const lines = detail.data.lines;
  const workOrders = request.demandWorkOrders;
  const action = detailAction(request, lines);
  const picked = pickedNotIssued(lines);
  const uom = lines.length === 1 ? (lines[0]?.uomCode ?? '') : '';
  const closedEntry = history.data?.find((entry) => entry.eventCode === 'CLOSED');

  const notice = (() => {
    if (request.releaseFailed) {
      return <AlertBanner variant="error">{request.releaseErrorText}</AlertBanner>;
    }
    if (request.status === 'CLOSED') {
      const issued = lines.reduce((sum, line) => sum + line.issued, 0);
      const closedQty = lines.reduce((sum, line) => sum + lineClosedQty(request, line), 0);
      const reason =
        request.closeReasonDetailCode === null
          ? ''
          : (reasons.data?.names.get(request.closeReasonDetailCode) ??
            request.closeReasonDetailCode);
      const text = [
        td.closed(qtyWithUom(issued, uom), qtyWithUom(closedQty, uom), reason),
        closedEntry === undefined
          ? ''
          : td.closedBy(
              plantMinute(closedEntry.occurredAt),
              closedEntry.actorName ?? td.systemActor,
            ),
      ]
        .filter((part) => part !== '')
        .join(' ');
      return (
        <AlertBanner variant="success">
          <span className="replenishment-banner-line">{text}</span>
          {request.closeRemark !== null && request.closeRemark !== '' && (
            <span className="replenishment-banner-line">
              {td.closedRemark(request.closeRemark)}
            </span>
          )}
        </AlertBanner>
      );
    }
    if (request.status === 'CANCELLED') {
      return <AlertBanner variant="info">{td.cancelled}</AlertBanner>;
    }
    if (request.status === 'DONE') return <AlertBanner variant="info">{td.done}</AlertBanner>;
    if (action === 'close' && picked > 0) {
      return (
        <AlertBanner variant="info">{td.pickedNotIssued(qtyWithUom(picked, uom))}</AlertBanner>
      );
    }
    return null;
  })();

  const errorBanner = (() => {
    const error = cancel.error ?? (dialog === 'close' ? null : close.error);
    if (error === null) return null;
    const text = writeErrorText(error);
    if (text === null) return <SaveErrorBanner error={error} />;
    return (
      <AlertBanner
        variant="error"
        action={
          <Button variant="outlined" size="sm" onClick={reload}>
            {t.common.reload}
          </Button>
        }
      >
        {text}
      </AlertBanner>
    );
  })();

  const actions =
    action === 'cancel' ? (
      <Button
        variant="outlined"
        size="sm"
        onClick={() => {
          cancel.reset();
          setDialog('cancel');
        }}
      >
        {td.cancel}
      </Button>
    ) : action === 'close' ? (
      <>
        {picked > 0 && (
          <span id={lockId} className="visually-hidden">
            {td.pickedLock(qtyWithUom(picked, uom))}
          </span>
        )}
        <Button
          size="sm"
          disabled={picked > 0}
          aria-describedby={picked > 0 ? lockId : undefined}
          onClick={() => {
            close.reset();
            setDialog('close');
          }}
        >
          {td.closeRemaining}
        </Button>
      </>
    ) : null;

  return (
    <div className="replenishment-detail">
      <div className="replenishment-detail-title">
        <h2 className="pane-title">{request.no}</h2>
        <StatusChips request={request} />
        {actions !== null && <span className="replenishment-detail-actions">{actions}</span>}
      </div>
      {notice}
      {errorBanner}
      <DetailHead
        label={td.label}
        cells={[
          {
            key: 'origin',
            label: td.head.origin,
            value:
              request.origin === null
                ? t.common.none
                : ((t.origin as Record<string, string>)[request.origin] ?? request.origin),
          },
          {
            key: 'requestedAt',
            label: td.head.requestedAt,
            value: `${plantMinute(request.requestedAt)} ${
              request.origin === 'AUTO' ? td.autoActor : ''
            }`.trim(),
          },
          {
            key: 'productionWarehouse',
            label: td.head.productionWarehouse,
            value: productionWarehouseText(
              productionWarehouses,
              request.productionWarehouseId,
              request.productionWarehouseName,
            ),
          },
          { key: 'source', label: td.head.source, value: request.sourceWarehouseName },
          { key: 'destination', label: td.head.destination, value: request.destinationName },
          ...(request.remarks !== null && request.remarks !== ''
            ? [{ key: 'remarks', label: td.head.remarks, value: request.remarks }]
            : []),
        ]}
      />

      <Tabs
        className="material-issue-status-tabs"
        size="md"
        aria-label={td.label}
        value={tab}
        onChange={(next) =>
          setPickedTab({
            requestId,
            tab: next === 'history' || next === 'issues' || next === 'workOrders' ? next : 'lines',
          })
        }
        items={[
          {
            value: 'lines',
            label: td.tabs.lines(lines.length),
            content:
              tab === 'lines' ? (
                <div className="material-issue-status-tab-body">
                  <div className="replenishment-table-scroll replenishment-box">
                    <table className="replenishment-table" aria-label={td.lines.label}>
                      <thead>
                        <tr>
                          <th scope="col">{td.lines.itemCode}</th>
                          <th scope="col">{td.lines.itemName}</th>
                          <th scope="col">{messages.common.itemSpec}</th>
                          <th scope="col" className="is-number">
                            {td.lines.requested}
                          </th>
                          <th scope="col" className="is-number">
                            {td.lines.picked}
                          </th>
                          <th scope="col" className="is-number">
                            {td.lines.issued}
                          </th>
                          <th scope="col" className="is-number">
                            {td.lines.closed}
                          </th>
                          <th scope="col" className="is-number">
                            {td.lines.shortage}
                          </th>
                          {workOrders === null ? null : (
                            <th scope="col">{td.lines.productionLine}</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((line) => {
                          const closedQty = lineClosedQty(request, line);
                          return (
                            <tr key={line.id}>
                              <td className="replenishment-code">{line.itemCode}</td>
                              <td>{line.itemName}</td>
                              <td>
                                <ItemSpec of={{ itemCode: line.itemCode }} />
                              </td>
                              <td data-align="center">
                                <QtyWithPackageFit
                                  qty={qtyWithUom(line.requested, line.uomCode)}
                                  note={packageFitDetailOf(line)}
                                />
                              </td>
                              <td data-align="center">{formatQty(line.picked)}</td>
                              <td data-align="center">{formatQty(line.issued)}</td>
                              <td data-align="center">
                                {closedQty > 0 ? formatQty(closedQty) : t.common.none}
                              </td>
                              <td data-align="center">
                                {line.shortage > 0 ? formatQty(line.shortage) : t.common.none}
                              </td>
                              {workOrders === null ? null : (
                                <td>
                                  {line.lineCodes.length === 0
                                    ? t.common.none
                                    : line.lineCodes.join(', ')}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null,
          },
          {
            value: 'issues',
            label: td.tabs.issues(request.goodsIssues.length),
            content:
              tab === 'issues' ? (
                <div className="material-issue-status-tab-body">
                  {request.goodsIssues.length === 0 ? (
                    <p className="field-note">{td.goodsIssues.empty}</p>
                  ) : (
                    <div className="replenishment-table-scroll replenishment-box">
                      <table className="replenishment-table" aria-label={td.goodsIssues.label}>
                        <thead>
                          <tr>
                            <th scope="col">{td.goodsIssues.no}</th>
                            <th scope="col">{td.goodsIssues.issuedAt}</th>
                            <th scope="col">{td.goodsIssues.elapsed}</th>
                            <th scope="col">{td.goodsIssues.received}</th>
                            <th scope="col">
                              <span className="replenishment-th-tip">
                                {td.goodsIssues.action}
                                <InfoTip text={`${t.arrival.pdaNote}\n${t.arrival.footNote}`} />
                              </span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {request.goodsIssues.map((issue) => {
                            const partly = isPartlyReceived(issue);
                            const arrival =
                              issue.received && !partly
                                ? undefined
                                : arrivals.byId.get(issue.goodsIssueId);
                            const late =
                              arrival !== undefined && arrival.elapsedDays >= ELAPSED_WARN_DAYS;
                            return (
                              <tr key={issue.goodsIssueId}>
                                <td className="replenishment-code">{issue.goodsIssueNo}</td>
                                <td data-align="center">{plantMinute(issue.issuedAt)}</td>
                                <td
                                  data-align="center"
                                  className={late ? 'replenishment-late' : undefined}
                                >
                                  {arrival === undefined
                                    ? t.common.none
                                    : t.arrival.elapsed(arrival.elapsedDays)}
                                </td>
                                <td>
                                  <Chip
                                    size="sm"
                                    status={
                                      partly ? 'warning' : issue.received ? 'success' : 'info'
                                    }
                                  >
                                    {partly
                                      ? td.goodsIssues.receivedPartly
                                      : issue.received
                                        ? td.goodsIssues.receivedYes
                                        : td.goodsIssues.receivedNo}
                                  </Chip>
                                </td>
                                <td data-align="center">
                                  {arrival === undefined ? (
                                    t.common.none
                                  ) : (
                                    <Button
                                      variant="outlined"
                                      size="sm"
                                      onClick={() => setReceiving({ arrival, remainder: partly })}
                                    >
                                      {partly ? td.goodsIssues.receiveRest : td.goodsIssues.receive}
                                    </Button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : null,
          },
          ...(workOrders === null
            ? []
            : [
                {
                  value: 'workOrders',
                  label: td.tabs.workOrders(workOrders.length),
                  content:
                    tab === 'workOrders' ? (
                      <div className="material-issue-status-tab-body">
                        {workOrders.length === 0 ? (
                          <p className="field-note">{td.workOrders.empty}</p>
                        ) : (
                          <div className="replenishment-table-scroll replenishment-box">
                            <table className="replenishment-table" aria-label={td.workOrders.label}>
                              <thead>
                                <tr>
                                  <th scope="col">{td.workOrders.no}</th>
                                  <th scope="col">{td.workOrders.productionDate}</th>
                                  <th scope="col">{td.workOrders.productionLine}</th>
                                  <th scope="col">{td.workOrders.itemCode}</th>
                                  <th scope="col">{td.workOrders.itemName}</th>
                                  <th scope="col">{messages.common.itemSpec}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {workOrders.map((workOrder) => (
                                  <tr key={workOrder.workOrderId}>
                                    <td className="replenishment-code">{workOrder.workOrderNo}</td>
                                    <td data-align="center">{formatDay(demandDayOf(workOrder))}</td>
                                    <td>
                                      {workOrder.productionLine === null
                                        ? t.common.none
                                        : lineText(workOrder.productionLine)}
                                    </td>
                                    <td className="replenishment-code">
                                      {workOrder.item?.itemCode ?? t.common.none}
                                    </td>
                                    <td>
                                      {workOrder.item === null
                                        ? t.common.none
                                        : localName(workOrder.item.itemName, workOrder.item.nameVi)}
                                    </td>
                                    <td>
                                      {workOrder.item === null ? null : (
                                        <ItemSpec of={{ itemCode: workOrder.item.itemCode }} />
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ) : null,
                },
              ]),
          {
            value: 'history',
            label: td.tabs.history(history.data === undefined ? '' : String(history.data.length)),
            content:
              tab === 'history' ? (
                <div className="material-issue-status-tab-body">
                  {history.isError ? (
                    <AlertBanner
                      variant="error"
                      action={
                        <Button variant="outlined" size="sm" onClick={() => void history.refetch()}>
                          {messages.common.retry}
                        </Button>
                      }
                    >
                      {td.historyFailed}
                    </AlertBanner>
                  ) : history.isPending ? (
                    <Skeleton variant="rect" height="3rem" />
                  ) : history.data.length === 0 ? (
                    <p className="field-note">{td.noHistory}</p>
                  ) : (
                    <div className="material-issue-status-box">
                      <table
                        className="material-issue-status-lines material-issue-status-history replenishment-history-table"
                        aria-label={td.history}
                      >
                        <colgroup>
                          <col style={{ width: '8rem' }} />
                          <col />
                          <col style={{ width: '7rem' }} />
                        </colgroup>
                        <thead>
                          <tr>
                            <th scope="col">{td.historyHead.at}</th>
                            <th scope="col">{td.historyHead.actor}</th>
                            <th scope="col">{td.historyHead.kind}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {history.data.map((entry, index) => (
                            <tr key={`${entry.occurredAt}-${String(index)}`}>
                              <td data-align="center">{plantMinute(entry.occurredAt)}</td>
                              <td>{entry.actorName ?? td.systemActor}</td>
                              <td data-align="center">
                                {td.events[entry.eventCode] ?? entry.eventCode}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : null,
          },
        ]}
      />

      <Dialog
        className="dialog-icon-cancel"
        open={dialog === 'cancel'}
        onClose={() => setDialog(null)}
        title={t.cancelDialog.title(request.no)}
        size="md"
        footer={
          <>
            <Button variant="outlined" onClick={() => setDialog(null)}>
              {t.cancelDialog.close}
            </Button>
            <Button
              loading={cancel.isSaving}
              onClick={() => cancel.write({ versionNo: request.versionNo })}
            >
              {t.cancelDialog.submit}
            </Button>
          </>
        }
      >
        <p className="dialog-text">{t.cancelDialog.body}</p>
      </Dialog>
      {dialog === 'close' && (
        <CloseDialog open detail={detail.data} close={close} onClose={() => setDialog(null)} />
      )}
      {receiving !== null && (
        <ReceiveDialog
          arrival={receiving.arrival}
          remainder={receiving.remainder}
          onClose={() => setReceiving(null)}
          onStale={() => {
            setReceiving(null);
            reload();
          }}
        />
      )}
    </div>
  );
};
