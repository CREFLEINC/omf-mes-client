import {
  AlertBanner,
  Button,
  Chip,
  Dialog,
  Icon,
  Skeleton,
  Tabs,
  TextField,
  useToast,
} from '@crefle/web-ui';
import { isForbidden, type DemandWorkOrder } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { Fragment, useId, useRef, useState } from 'react';

import { cartLoadText, roundedDetailOf } from '../../patterns/cart-load';
import { DatePicker } from '../../patterns/date-picker';
import { DetailHead } from '../../patterns/detail-head';
import { InfoTip } from '../../patterns/info-tip';
import { ItemSpec } from '../../patterns/item-spec';
import { localName } from '../../patterns/master-name';
import { SaveErrorBanner } from '../../patterns/master';
import { QtyWithPackageFit } from '../../patterns/package-fit-tip';
import { plantToday } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { Select } from '../../patterns/select';
import {
  hasErrorCode,
  statusKeys,
  useCancelRequest,
  useDestinationOptions,
  useLocationAliases,
  useRequestDetail,
  useReasonNames,
  useRequestHistory,
  useUpdateRequest,
  useWorkOrderWarehouseOptions,
} from './queries';
import {
  dateEffect,
  editScope,
  formatDay,
  formatQty,
  historyDetail,
  historyKind,
  plantMinute,
  isReleaseFailed,
  lineShortage,
  quantityError,
  STATUS_TONE,
  statusLabel,
} from './status';
import {
  CompletionBand,
  ExcessNotice,
  isIssued,
  issueQtyOf,
  LotRows,
  NoLotsNotice,
} from './lot-rows';
import type {
  MaterialIssueRequestDetailView,
  MaterialIssueRequestLineView,
  MaterialIssueRequestUpdate,
} from './api-types';

const t = messages.materialIssueStatus;

const HOLIDAY_ACK_REQUIRED = 'HOLIDAY_ACK_REQUIRED';

const itemText = (line: MaterialIssueRequestLineView): string => line.itemCode;

const productionLineText = (workOrders: readonly DemandWorkOrder[]): string => {
  const names = new Map<string, string>();
  for (const { productionLine } of workOrders) {
    if (productionLine !== null) {
      names.set(
        productionLine.lineCode,
        `${productionLine.lineCode} ${localName(productionLine.lineName, productionLine.nameVi)}`,
      );
    }
  }
  return names.size === 0 ? '—' : [...names.values()].join(', ');
};

type DialogState = 'date' | 'holiday' | 'cancel' | null;

export interface DetailPanelProps {
  requestId: number;
  releaseNote?: string | null;
}

type DetailTab = 'items' | 'history';

const EVENT_TONE: Partial<Record<string, 'info' | 'error' | 'idle'>> = {
  RELEASED: 'info',
  RELEASE_FAILED: 'error',
  CANCELLED: 'error',
};

export const DetailPanel = ({ requestId, releaseNote = null }: DetailPanelProps) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const titleId = useId();
  const detail = useRequestDetail(requestId);
  const history = useRequestHistory(requestId);
  const [pickedTab, setPickedTab] = useState<{ requestId: number; tab: DetailTab } | null>(null);
  const tab: DetailTab = pickedTab?.requestId === requestId ? pickedTab.tab : 'items';
  const reasons = useReasonNames();
  const reasonName = (code: string): string => reasons.data?.get(code) ?? code;
  const today = plantToday();

  const [seeded, setSeeded] = useState<MaterialIssueRequestDetailView | null>(null);
  const [qty, setQty] = useState<ReadonlyMap<number, string>>(new Map());
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dateDraft, setDateDraft] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const pendingDateRef = useRef<string | null>(null);

  if (detail.data !== undefined && detail.data !== seeded) {
    setSeeded(detail.data);
    setQty(
      new Map(
        detail.data.lines.map((line) => [
          line.materialIssueRequestLineId,
          String(line.requestedQty),
        ]),
      ),
    );
    setSource(String(detail.data.materialIssueRequest.sourceWarehouseId ?? ''));
    setDestination(String(detail.data.materialIssueRequest.destinationLocationId ?? ''));
  }

  const request = detail.data?.materialIssueRequest;
  const scope = request === undefined ? 'none' : editScope(request);
  const warehouses = useWorkOrderWarehouseOptions(
    scope === 'all' ? (request?.workOrderId ?? null) : null,
  );
  const destinations = useDestinationOptions(
    scope === 'all' ? (request?.destinationLocationId ?? null) : null,
  );
  const locationText = useLocationAliases(
    (detail.data?.lines ?? []).flatMap((line) =>
      (line.lots ?? []).flatMap((lot) =>
        lot.locationCode === undefined ||
        lot.locationCode === null ||
        lot.locationAliasName !== undefined
          ? []
          : [lot.locationCode],
      ),
    ),
  );

  const canCancel =
    request !== undefined &&
    (scope === 'all' ||
      (request.wholeLot === true &&
        request.displayStatus === 'IN_PROGRESS' &&
        (detail.data?.lines ?? []).every((line) => line.issuedQty === 0)));

  const update = useUpdateRequest(requestId, (saved) => {
    setDialog(null);
    const date = pendingDateRef.current;
    pendingDateRef.current = null;
    if (date === null) toast.show({ variant: 'success', description: t.toast.saved });
    else
      toast.show({
        variant: 'success',
        description:
          date <= today
            ? t.toast.releasedNow(formatDay(date))
            : t.toast.dateChanged(formatDay(date)),
      });
    queryClient.setQueryData(statusKeys.detail(requestId), saved);
  });
  const cancel = useCancelRequest(requestId, () => {
    setDialog(null);
    if (request !== undefined) {
      toast.show({ variant: 'success', description: t.toast.cancelled(request.issueRequestNo) });
    }
  });

  const reload = (): void => {
    update.reset();
    cancel.reset();
    setSeeded(null);
    void detail.refetch();
    void history.refetch();
  };

  if (dialog === 'date' && hasErrorCode(update.error, HOLIDAY_ACK_REQUIRED)) {
    setDialog('holiday');
  }

  const body = () => {
    if (detail.isError) {
      const error = toApiError(detail.error);
      if (error.kind === 'http' && error.status === 404) {
        return <AlertBanner variant="error">{t.detail.notFound}</AlertBanner>;
      }
      return (
        <AlertBanner
          variant="error"
          title={t.detail.loadFailed}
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
    const qtyLocked =
      request.wholeLot === true &&
      request.displayStatus === 'IN_PROGRESS' &&
      lines.some((line) => (line.pickedQty ?? 0) > 0);
    const qtyError = scope === 'none' || qtyLocked ? null : quantityError(lines, qty, itemText);
    const lineChanges = lines
      .filter(
        (line) =>
          qty.get(line.materialIssueRequestLineId) !== undefined &&
          Number(qty.get(line.materialIssueRequestLineId)) !== line.requestedQty,
      )
      .map((line) => ({
        materialIssueRequestLineId: line.materialIssueRequestLineId,
        requestedQty: Number(qty.get(line.materialIssueRequestLineId)),
      }));
    const sourceChanged =
      scope === 'all' && source !== String(request.sourceWarehouseId ?? '') && source !== '';
    const destinationChanged =
      scope === 'all' &&
      request.destinationLocationId !== null &&
      destination !== String(request.destinationLocationId) &&
      destination !== '';
    const dirty = lineChanges.length > 0 || sourceChanged || destinationChanged;

    const save = (): void => {
      const patch: MaterialIssueRequestUpdate = {
        versionNo: request.versionNo,
        ...(lineChanges.length > 0 ? { lines: lineChanges } : {}),
        ...(sourceChanged ? { sourceWarehouseId: Number(source) } : {}),
        ...(destinationChanged ? { destinationLocationId: Number(destination) } : {}),
      };
      pendingDateRef.current = null;
      update.write(patch);
    };

    const sendDate = (acknowledgeHoliday: boolean): void => {
      pendingDateRef.current = dateDraft;
      update.write({
        versionNo: request.versionNo,
        issueWorkDate: dateDraft,
        ...(acknowledgeHoliday ? { acknowledgeHoliday: true } : {}),
      });
    };

    const notice = (() => {
      if (isReleaseFailed(request)) {
        return (
          <AlertBanner variant="error">
            {t.detail.releaseFailed(request.releaseErrorText ?? '')}
          </AlertBanner>
        );
      }
      if (request.displayStatus === 'IN_PROGRESS' && scope === 'quantity') {
        return (
          <AlertBanner variant="warning">
            {request.wholeLot === true ? t.detail.wholeLot.locked : t.detail.locked}
          </AlertBanner>
        );
      }
      if (request.displayStatus === 'CANCELLED') {
        return <AlertBanner variant="info">{t.detail.cancelled}</AlertBanner>;
      }
      if (request.displayStatus === 'DONE') {
        const reason =
          request.closeReasonCode === null || request.closeReasonCode === undefined
            ? undefined
            : t.closeReasons[request.closeReasonCode];
        const picked = lines.reduce(
          (sum, line) => sum + Math.max(0, (line.pickedQty ?? 0) - line.issuedQty),
          0,
        );
        if (reason === undefined) return null;
        return (
          <AlertBanner variant="info">
            {t.detail.closed(reason, picked > 0 ? formatQty(picked) : '')}
          </AlertBanner>
        );
      }
      if (scope === 'none') return <AlertBanner variant="info">{t.detail.legacy}</AlertBanner>;
      return null;
    })();

    const errorBanner = (() => {
      const error = update.error ?? cancel.error;
      if (error === null || hasErrorCode(error, HOLIDAY_ACK_REQUIRED)) return null;
      if (error.kind === 'validation') {
        if (error.errors.some((item) => item.field === 'sourceWarehouseId')) {
          return (
            <AlertBanner
              variant="error"
              action={
                <Button variant="outlined" size="sm" onClick={reload}>
                  {t.errors.reload}
                </Button>
              }
            >
              {t.errors.sourceWarehouseInvalid}
            </AlertBanner>
          );
        }
        if (error.errors.some((item) => item.code === 'RANGE')) {
          return <AlertBanner variant="error">{t.errors.belowIssued}</AlertBanner>;
        }
      }
      if (request.wholeLot === true) {
        const locked =
          error.kind === 'stateLocked' ||
          (error.kind === 'conflict' && error.code === 'STATE_LOCKED');
        if (locked && update.error !== null) {
          return <AlertBanner variant="error">{t.detail.wholeLot.saveLocked}</AlertBanner>;
        }
        if (cancel.error !== null && error.kind !== 'network') {
          const message =
            error.kind === 'conflict'
              ? error.message
              : error.kind === 'stateLocked' || error.kind === 'validation'
                ? error.errors[0]?.message
                : error.message;
          if (message !== undefined && message !== '') {
            return <AlertBanner variant="error">{message}</AlertBanner>;
          }
        }
      }
      if (error.kind === 'conflict' || error.kind === 'stateLocked') {
        return (
          <AlertBanner
            variant="error"
            action={
              <Button variant="outlined" size="sm" onClick={reload}>
                {t.errors.reload}
              </Button>
            }
          >
            {error.kind === 'conflict' ? t.errors.versionConflict : t.errors.stateLocked}
          </AlertBanner>
        );
      }
      return <SaveErrorBanner error={error} />;
    })();

    const dateHint = t.detail.hints[request.displayStatus];
    const wholeLot = request.wholeLot === true;
    const issued = isIssued(request);
    const showIncoming = lines.some((line) => (line.incomingQty ?? 0) > 0);
    const showCart = !wholeLot && lines.some((line) => line.cartLoadQty != null);
    const requestedQtyShown = (line: MaterialIssueRequestLineView): number => {
      if (scope === 'none' || qtyLocked) return line.requestedQty;
      return Number(qty.get(line.materialIssueRequestLineId) ?? line.requestedQty);
    };
    const showTransferredIn = lines.some((line) => (line.transferredInQty ?? 0) > 0);
    const showLocation = lines.some((line) => (line.lots ?? []).length > 0);

    return (
      <div className="material-issue-status-detail detail-foot-fill">
        {wholeLot && request.completion !== undefined && request.completion !== null ? (
          <CompletionBand completion={request.completion} />
        ) : null}
        {notice}
        {errorBanner}

        <DetailHead
          label={t.detail.headLabel}
          className="material-issue-status-head"
          cells={[
            { key: 'workOrder', label: t.columns.workOrder, value: request.workOrderNo },
            ...(request.demandWorkOrders === undefined
              ? []
              : [
                  {
                    key: 'productionLine',
                    label: t.columns.productionLine,
                    value: productionLineText(request.demandWorkOrders),
                  },
                ]),
            {
              key: 'productionDate',
              label: t.columns.productionDate,
              value: formatDay(request.productionDate),
            },
            {
              key: 'plan',
              label: t.detail.planLabel,
              value: request.productionPlanNo ?? '—',
            },
            {
              key: 'issueWorkDate',
              label: (
                <span className="info-label">
                  {t.detail.issueWorkDate}
                  {scope === 'all' && dateHint !== undefined && <InfoTip text={dateHint} />}
                </span>
              ),
              valueClassName: 'material-issue-status-head-inline',
              value: (
                <>
                  <span>{formatDay(request.issueWorkDate)}</span>
                  {scope === 'all' && (
                    <Button
                      variant="text"
                      size="sm"
                      onClick={() => {
                        update.reset();
                        setDateDraft(request.issueWorkDate ?? today);
                        setDialog('date');
                      }}
                    >
                      {t.detail.changeDate}
                    </Button>
                  )}
                </>
              ),
            },
            {
              key: 'sourceWarehouse',
              label: t.detail.sourceWarehouse,
              size: 'wide',
              valueClassName: 'material-issue-status-head-control',
              value:
                scope === 'all' ? (
                  <Select
                    aria-label={t.detail.sourceWarehouse}
                    value={source}
                    options={withCurrent(
                      warehouses.data ?? [],
                      source,
                      request.sourceWarehouseName,
                    )}
                    onChange={setSource}
                  />
                ) : (
                  (request.sourceWarehouseName ?? '—')
                ),
            },
            {
              key: 'issueCompletedDate',
              label: t.columns.issueCompletedDate,
              value:
                request.issueCompletedDate === null || request.issueCompletedDate === undefined
                  ? '—'
                  : formatDay(request.issueCompletedDate),
            },
            {
              key: 'destination',
              label: t.detail.destination,
              size: 'wide',
              valueClassName: 'material-issue-status-head-control',
              value:
                scope === 'all' && request.destinationLocationId !== null ? (
                  <Select
                    aria-label={t.detail.destination}
                    value={destination}
                    options={withCurrent(
                      destinations.data ?? [],
                      destination,
                      request.destinationLabel,
                    )}
                    onChange={setDestination}
                  />
                ) : (
                  request.destinationLabel
                ),
            },
            ...(request.displayStatus === 'WAITING' && releaseNote !== null
              ? [
                  {
                    key: 'release',
                    label: t.autoRelease.rowLabel,
                    size: 'row' as const,
                    value: <span className="material-issue-release-note">{releaseNote}</span>,
                  },
                ]
              : []),
          ]}
        />

        <Tabs
          className="material-issue-status-tabs"
          size="md"
          aria-label={t.detail.label}
          value={tab}
          onChange={(next) =>
            setPickedTab({ requestId, tab: next === 'history' ? 'history' : 'items' })
          }
          items={[
            {
              value: 'items',
              label: t.detail.itemsTab,
              content:
                tab === 'items' ? (
                  <div className="material-issue-status-tab-body">
                    <div className="material-issue-status-box">
                      <table
                        className="material-issue-status-lines"
                        aria-label={t.detail.lines.label}
                      >
                        <thead>
                          <tr>
                            <th scope="col">{t.detail.lines.itemCode}</th>
                            <th scope="col">{t.detail.lines.itemName}</th>
                            <th scope="col">{messages.common.itemSpec}</th>
                            {showLocation ? <th scope="col">{t.detail.lines.location}</th> : null}
                            <th scope="col">
                              {t.detail.lines.requested}
                              {scope !== 'none' && !qtyLocked && (
                                <span className="required-mark" aria-hidden="true">
                                  {' *'}
                                </span>
                              )}
                            </th>
                            {showCart ? <th scope="col">{t.detail.lines.cart}</th> : null}
                            <th scope="col">{t.detail.lines.picked}</th>
                            {wholeLot ? (
                              <>
                                <th scope="col">
                                  {issued ? t.detail.wholeLot.issued : t.detail.wholeLot.planned}
                                </th>
                                <th scope="col">{t.detail.wholeLot.excess}</th>
                              </>
                            ) : (
                              <>
                                <th scope="col">{t.detail.lines.issued}</th>
                                <th scope="col">{t.detail.lines.outstanding}</th>
                              </>
                            )}
                            {showTransferredIn ? (
                              <th scope="col">{t.detail.lines.transferredIn}</th>
                            ) : null}
                            {showIncoming ? <th scope="col">{t.detail.lines.incoming}</th> : null}
                            <th scope="col">{t.detail.lines.shortage}</th>
                            {wholeLot ? (
                              <th scope="col" aria-label={t.detail.wholeLot.chip} />
                            ) : null}
                          </tr>
                        </thead>
                        <tbody>
                          {lines.map((line) => (
                            <Fragment key={line.materialIssueRequestLineId}>
                              <tr className="material-issue-status-line-row">
                                <td data-align="start">
                                  <span className="material-issue-status-code">
                                    {itemText(line)}
                                  </span>
                                </td>
                                <td data-align="start">{line.itemName}</td>
                                <td data-align="start">
                                  <ItemSpec of={{ itemCode: line.itemCode }} />
                                </td>
                                {showLocation ? <td /> : null}
                                <td data-align="end">
                                  {scope === 'none' || qtyLocked ? (
                                    <QtyWithPackageFit
                                      iconFirst
                                      qty={formatQty(line.requestedQty)}
                                      note={roundedDetailOf({ ...line, uom: line.uomCode })}
                                    />
                                  ) : (
                                    <TextField
                                      size="sm"
                                      inputMode="decimal"
                                      aria-label={t.detail.lines.qtyLabel(itemText(line))}
                                      aria-required="true"
                                      value={qty.get(line.materialIssueRequestLineId) ?? ''}
                                      onChange={(event) => {
                                        update.reset();
                                        setQty((prev) =>
                                          new Map(prev).set(
                                            line.materialIssueRequestLineId,
                                            event.target.value,
                                          ),
                                        );
                                      }}
                                    />
                                  )}
                                </td>
                                {showCart ? (
                                  <td data-align="end">
                                    {cartLoadText(
                                      requestedQtyShown(line),
                                      line.cartLoadQty,
                                      line.uomCode,
                                    ) ?? ''}
                                  </td>
                                ) : null}
                                <td data-align="end">{formatQty(line.pickedQty ?? 0)}</td>
                                {wholeLot ? (
                                  <>
                                    <td data-align="end">{formatQty(issueQtyOf(line, issued))}</td>
                                    <td data-align="end">{formatQty(line.excessQty ?? 0)}</td>
                                  </>
                                ) : (
                                  <>
                                    <td data-align="end">{formatQty(line.issuedQty)}</td>
                                    <td data-align="end">
                                      {formatQty(
                                        line.outstandingQty ??
                                          Math.max(0, line.requestedQty - line.issuedQty),
                                      )}
                                    </td>
                                  </>
                                )}
                                {showTransferredIn ? (
                                  <td data-align="end">
                                    {(line.transferredInQty ?? 0) > 0
                                      ? formatQty(line.transferredInQty ?? 0)
                                      : ''}
                                  </td>
                                ) : null}
                                {showIncoming ? (
                                  <td data-align="end">
                                    {(line.incomingQty ?? 0) > 0
                                      ? formatQty(line.incomingQty ?? 0)
                                      : ''}
                                  </td>
                                ) : null}
                                <td data-align="end">
                                  {lineShortage(line) > 0 && (
                                    <Chip size="sm" status="warning">
                                      {formatQty(lineShortage(line))}
                                    </Chip>
                                  )}
                                </td>
                                {wholeLot ? <td /> : null}
                              </tr>
                              {wholeLot ? (
                                <LotRows
                                  line={line}
                                  picking={lines.some((each) => (each.pickedQty ?? 0) > 0)}
                                  qtyColumn={5}
                                  columns={9 + (showIncoming ? 1 : 0) + (showTransferredIn ? 1 : 0)}
                                  locationText={locationText}
                                />
                              ) : null}
                            </Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {qtyError !== null && (
                      <p className="field-error" role="alert">
                        {qtyError}
                      </p>
                    )}
                    {wholeLot ? <NoLotsNotice lines={lines} /> : null}
                    {wholeLot ? <ExcessNotice lines={lines} issued={issued} /> : null}
                  </div>
                ) : null,
            },
            {
              value: 'history',
              label: t.detail.historyTab(
                history.data === undefined ? '' : String(history.data.length),
              ),
              content:
                tab === 'history' ? (
                  <div className="material-issue-status-tab-body">
                    {history.isError ? (
                      <AlertBanner
                        variant="error"
                        action={
                          <Button
                            variant="outlined"
                            size="sm"
                            onClick={() => void history.refetch()}
                          >
                            {messages.common.retry}
                          </Button>
                        }
                      >
                        {(() => {
                          const error = toApiError(history.error);
                          return isForbidden(error)
                            ? messages.httpError.forbidden
                            : t.detail.historyFailed;
                        })()}
                      </AlertBanner>
                    ) : history.isPending ? (
                      <Skeleton variant="rect" height="3rem" />
                    ) : history.data.length === 0 ? (
                      <p className="field-note">{t.detail.noHistory}</p>
                    ) : (
                      <div className="material-issue-status-box">
                        <table
                          className="material-issue-status-lines material-issue-status-history"
                          aria-label={t.detail.history}
                        >
                          <thead>
                            <tr>
                              <th scope="col">{t.detail.historyHead.at}</th>
                              <th scope="col">{t.detail.historyHead.actor}</th>
                              <th scope="col">{t.detail.historyHead.kind}</th>
                              <th scope="col">{t.detail.historyHead.content}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {history.data.map((entry, index) => {
                              const content = historyDetail(entry, reasonName);
                              return (
                                <tr key={`${entry.occurredAt}-${String(index)}`}>
                                  <td data-align="center">{plantMinute(entry.occurredAt)}</td>
                                  <td>{entry.actorName ?? t.detail.systemActor}</td>
                                  <td data-align="center">
                                    <Chip size="sm" status={EVENT_TONE[entry.eventCode] ?? 'idle'}>
                                      {historyKind(entry)}
                                    </Chip>
                                  </td>
                                  <td data-align="start">{content === '' ? '—' : content}</td>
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
          ]}
        />

        {scope !== 'none' && !qtyLocked && (
          <div className="form-actions detail-foot-actions">
            <Button
              variant="outlined"
              disabled={!dirty || update.isSaving}
              onClick={() => {
                update.reset();
                setSeeded(null);
              }}
            >
              {t.detail.revert}
            </Button>
            <Button
              disabled={!dirty || qtyError !== null || update.isSaving}
              loading={update.isSaving && pendingDateRef.current === null}
              onClick={save}
            >
              {t.detail.save}
            </Button>
          </div>
        )}

        <Dialog
          className="dialog-icon-edit"
          open={dialog === 'date'}
          onClose={() => setDialog(null)}
          title={t.dateDialog.title}
          size="md"
          footer={
            <>
              <Button variant="outlined" onClick={() => setDialog(null)}>
                {t.dateDialog.cancel}
              </Button>
              <Button
                disabled={dateDraft === '' || update.isSaving}
                loading={update.isSaving}
                onClick={() => sendDate(false)}
              >
                {t.dateDialog.submit}
              </Button>
            </>
          }
        >
          <div className="dialog-stack">
            <p className="dialog-text">
              {t.dateDialog.current(request.issueRequestNo, formatDay(request.issueWorkDate))}
            </p>
            <DatePicker
              aria-label={t.dateDialog.field}
              value={dateDraft}
              onChange={(value) => {
                update.reset();
                setDateDraft(value);
              }}
            />
            <p
              className="iqc-inspection-action-note users-roles-dialog-note"
              data-tone="info"
              role="status"
            >
              <Icon name="info" size={16} aria-hidden />
              {dateEffect(dateDraft, today, request.displayStatus)}
            </p>
          </div>
        </Dialog>

        <Dialog
          className="dialog-icon-event"
          open={dialog === 'holiday'}
          onClose={() => setDialog('date')}
          title={t.holidayDialog.title}
          size="md"
          footer={
            <>
              <Button
                variant="outlined"
                onClick={() => {
                  update.reset();
                  setDialog('date');
                }}
              >
                {t.holidayDialog.back}
              </Button>
              <Button loading={update.isSaving} onClick={() => sendDate(true)}>
                {t.holidayDialog.submit}
              </Button>
            </>
          }
        >
          <div className="dialog-stack">
            <p className="dialog-text">{t.holidayDialog.body(formatDay(dateDraft))}</p>
            <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="info">
              <Icon name="info" size={16} aria-hidden />
              {t.holidayDialog.note}
            </p>
          </div>
        </Dialog>

        <Dialog
          className="dialog-icon-cancel"
          open={dialog === 'cancel'}
          onClose={() => setDialog(null)}
          title={t.cancelDialog.title(request.issueRequestNo)}
          size="md"
          footer={
            <>
              <Button variant="outlined" onClick={() => setDialog(null)}>
                {t.cancelDialog.close}
              </Button>
              <Button
                loading={cancel.isSaving}
                onClick={() =>
                  cancel.write({
                    versionNo: request.versionNo,
                    ...(cancelReason.trim() === '' ? {} : { reason: cancelReason.trim() }),
                  })
                }
              >
                {t.cancelDialog.submit}
              </Button>
            </>
          }
        >
          <div className="dialog-stack">
            <p className="dialog-text">
              {request.displayStatus === 'RELEASED'
                ? t.cancelDialog.released
                : t.cancelDialog.waiting}
            </p>
            {cancel.error !== null && <SaveErrorBanner error={cancel.error} />}
            <TextField
              label={t.cancelDialog.reason}
              placeholder={t.cancelDialog.reasonPlaceholder}
              value={cancelReason}
              fullWidth
              onChange={(event) => setCancelReason(event.target.value)}
            />
          </div>
        </Dialog>
      </div>
    );
  };

  return (
    <div className="material-issue-status-panel detail-foot-fill">
      <div className="material-issue-status-panel-head">
        <h2 id={titleId} className="pane-title material-issue-status-title">
          <span>{request === undefined ? t.detail.label : request.issueRequestNo}</span>
          {request?.wholeLot === true ? (
            <Chip size="sm" status="error">
              {t.detail.wholeLot.chip}
            </Chip>
          ) : null}
          {request !== undefined && (
            <Chip size="sm" status={STATUS_TONE[request.displayStatus]}>
              {statusLabel(request)}
            </Chip>
          )}
        </h2>
        {canCancel && (
          <Button
            variant="outlined"
            size="sm"
            onClick={() => {
              cancel.reset();
              setCancelReason('');
              setDialog('cancel');
            }}
          >
            {t.detail.cancel}
          </Button>
        )}
      </div>
      {body()}
    </div>
  );
};

const withCurrent = (
  options: { value: string; label: string }[],
  value: string,
  name: string | null | undefined,
): { value: string; label: string }[] =>
  value === '' || options.some((option) => option.value === value)
    ? options
    : [{ value, label: name ?? value }, ...options];
