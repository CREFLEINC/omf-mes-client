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
import { SaveErrorBanner } from '../../patterns/master';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import type { ApiError } from '@omf-mes/api-client';
import type { ReplenishmentArrival, ReplenishmentSettings } from './api-types';
import { CloseDialog } from './close-dialog';
import { useCancelRequest, useCloseRemaining } from './mutations';
import { useArrivalList, useCloseReasons, useDetail, useHistory } from './queries';
import { ReceiveDialog } from './receive-dialog';
import { StatusChips } from './request-list';
import {
  detailAction,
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

type DetailTab = 'lines' | 'issues' | 'history';

type DialogState = 'cancel' | 'close' | null;

/** 경과 이 일수 이상이면 노랑(표시만, 알림 없음 — 시안 검토 3). */
export const ELAPSED_WARN_DAYS = 3;

/** 도착 대기 출고를 한 번에 받는 수 — 한 요청의 출고 전표는 이보다 훨씬 적다. */
const ARRIVAL_PAGE_SIZE = 100;

/** 쓰기 실패 안내 — 409 판 충돌은 다시 불러오기, 상태 잠김은 사유별 문구. */
const writeErrorText = (error: ApiError): string | null => {
  if (hasErrorCode(error, 'VERSION_CONFLICT') || error.kind === 'conflict') {
    return t.errors.versionConflict;
  }
  if (hasErrorCode(error, 'PICKED_NOT_ISSUED')) return t.errors.pickedFirst;
  if (error.kind === 'stateLocked') return t.errors.stateLocked;
  return null;
};

/** 하루 앞 `YYYY-MM-DD` — 출고일 조건이 공장 날짜 경계에서 빠뜨리지 않게 하루 넉넉히. */
const dayBefore = (date: string): string => {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
};

/**
 * 이 요청의 도착 대기 출고 — 경과 일수와 [수령] 창의 줄(품목 · LOT · 수량)은 도착 대기 목록(계약 §2)에만 있다. 받지 않은 출고가
 * 있을 때만, 그 요청의 생산 창고 · 가장 이른 받지 않은 출고일부터 묻고 출고 전표 번호로 맞춘다.
 */
const useRequestArrivals = (
  plantId: number,
  request: ReplenishmentRequestView | undefined,
): { byId: Map<number, ReplenishmentArrival>; refetch: () => void } => {
  const pending = (request?.goodsIssues ?? []).filter((issue) => !issue.received);
  const earliest = pending
    .map((issue) => toPlantDateTimeParts(issue.issuedAt)?.date ?? '')
    .filter((date) => date !== '')
    .sort()[0];
  const arrivals = useArrivalList(
    plantId,
    {
      warehouse: request === undefined ? '' : String(request.productionWarehouseId),
      from: earliest === undefined ? '' : dayBefore(earliest),
      to: '',
    },
    1,
    ARRIVAL_PAGE_SIZE,
    pending.length > 0,
  );
  return {
    byId: new Map((arrivals.data?.items ?? []).map((row) => [row.goodsIssueId, row])),
    refetch: () => void arrivals.refetch(),
  };
};

export interface DetailPaneProps {
  plantId: number;
  requestId: number | null;
  /** 생산 창고 코드를 찾을 설정의 창고 목록(같은 이름 창고 가르기 · omf-all-around#483). */
  productionWarehouses: ReplenishmentSettings['warehouses'];
}

/**
 * 오른쪽 상세 — 고른 창고 보충 요청(입고 관리 짜임, 사용자 결정 2026-12-09). 고르기 전이면 빈 안내.
 * 고른 건이 바뀌면 열린 창 · 쓰기 오류까지 새로 — 다른 요청의 상태가 남지 않게.
 */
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

/**
 * 진행 없음은 [요청 취소], 진행 있음은 [잔량 마감](집고 출고 안 한 양이 있으면 잠김), 완료 · 마감 · 취소는 보기만. 출고 전표의 받지
 * 않은 줄은 [수령] — 수령은 현장 PDA 가 원칙이고 관리 웹은 PDA 를 쓸 수 없을 때의 예외다(#472).
 */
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
  const [receiving, setReceiving] = useState<ReplenishmentArrival | null>(null);
  /* 고른 탭 — 다른 요청을 고르면 「요청 품목」으로 돌아간다. */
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
      /* 사유와 메모를 섞지 않게 메모는 따로 한 줄(G1 확인 7). */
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

  /* 제목 줄 오른쪽 끝 — [요청 취소] 또는 [잔량 마감](시안 ①). */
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
        {/* 잠긴 까닭은 위 안내 줄(집었지만 출고하지 않은 양)이 이미 말한다 — 화면 읽기용으로만 남긴다(omf-all-around#360). */}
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

      {/*
       * 아래 탭 — 요청 품목 | 출고 전표 N | 이력 N(생산 창고 출고 상세와 같은 짜임 · 사용자 지시 2026-12-09). 상세 길이가 이력 ·
       * 전표 건수와 상관없이 고정된다.
       */}
      <Tabs
        className="material-issue-status-tabs"
        size="md"
        aria-label={td.label}
        value={tab}
        onChange={(next) =>
          setPickedTab({
            requestId,
            tab: next === 'history' ? 'history' : next === 'issues' ? 'issues' : 'lines',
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
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((line) => {
                          const closedQty = lineClosedQty(request, line);
                          return (
                            <tr key={line.id}>
                              <td className="replenishment-code">{line.itemCode}</td>
                              <td>{line.itemName}</td>
                              <td data-align="center">
                                {qtyWithUom(line.requested, line.uomCode)}
                                {packageFitDetailOf(line) === null ? null : (
                                  <span className="field-note replenishment-package-fit">
                                    {packageFitDetailOf(line)}
                                  </span>
                                )}
                              </td>
                              <td data-align="center">{formatQty(line.picked)}</td>
                              <td data-align="center">{formatQty(line.issued)}</td>
                              <td data-align="center">
                                {closedQty > 0 ? formatQty(closedQty) : t.common.none}
                              </td>
                              <td data-align="center">
                                {line.shortage > 0 ? formatQty(line.shortage) : t.common.none}
                              </td>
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
                  {/*
                   * 건수는 탭 이름에, 도착 대기는 수령 열 칩에 이미 있어 표 위 「N장 ⓘ」 줄을 걷었다(사용자 지적 2026-12-09).
                   * 수령은 현장 PDA 가 원칙이라는 ⓘ(#472)는 [수령] 단추가 있는 처리 열 머리로 옮겼다.
                   */}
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
                            const arrival = issue.received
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
                                <td data-align="center">
                                  <Chip size="sm" status={issue.received ? 'success' : 'info'}>
                                    {issue.received
                                      ? td.goodsIssues.receivedYes
                                      : td.goodsIssues.receivedNo}
                                  </Chip>
                                </td>
                                <td data-align="center">
                                  {/* 수령 창은 [수령] 단추로만 연다 — 받은 줄 · 아직 줄을 못 찾은 줄은 「—」. */}
                                  {arrival === undefined ? (
                                    t.common.none
                                  ) : (
                                    <Button
                                      variant="outlined"
                                      size="sm"
                                      onClick={() => setReceiving(arrival)}
                                    >
                                      {td.goodsIssues.receive}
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
                    /* 이력 표 — 생산 창고 출고 상세 이력과 같은 표(일시 · 작업자 · 구분). */
                    <div className="material-issue-status-box">
                      <table
                        className="material-issue-status-lines material-issue-status-history replenishment-history-table"
                        aria-label={td.history}
                      >
                        {/* 일시 · 구분은 좁게, 작업자가 남는 폭을 쓴다. */}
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
          arrival={receiving}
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
