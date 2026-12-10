import {
  AlertBanner,
  Button,
  Chip,
  DatePicker,
  Dialog,
  Icon,
  Skeleton,
  Tabs,
  TextField,
  useToast,
} from '@crefle/web-ui';
import { isForbidden } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { Fragment, useId, useRef, useState } from 'react';

import { DetailHead } from '../../patterns/detail-head';
import { InfoTip } from '../../patterns/info-tip';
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
import { CompletionBand, ExcessNotice, isIssued, issueQtyOf, LotRows } from './lot-rows';
import type {
  MaterialIssueRequestDetailView,
  MaterialIssueRequestLineView,
  MaterialIssueRequestUpdate,
} from './api-types';

const t = messages.materialIssueStatus;

const HOLIDAY_ACK_REQUIRED = 'HOLIDAY_ACK_REQUIRED';

const itemText = (line: MaterialIssueRequestLineView): string => line.itemCode;

type DialogState = 'date' | 'holiday' | 'cancel' | null;

export interface DetailPanelProps {
  requestId: number;
  /**
   * 0시 자동 배포가 이 공장에 듣지 않을 때의 안내(꺼짐 · 서버에서 꺼짐 · 내일부터). 「대기」 요청 상세에만 「배포」 줄로
   * 보인다(사용자 결정 2026-12-10). 없으면 줄을 두지 않는다.
   */
  releaseNote?: string | null;
}

/**
 * W-02-11 상세 — 「출고 요청」 탭 오른쪽 칸(사용자 결정 2026-12-09 — 두 탭을 합치며 덮는 창을 좌우 짜임으로 바꿨다).
 * 대기 · 배포는 출고 작업일 · 출발 생산 창고 · 입고지 · 수량 · 취소, 진행 중은 수량만(기출고 이상), 완료 · 취소 ·
 * 지금 방식 요청은 보기만. 목록에서 뺀 생산일 · 출고 완료일 · 입고지는 여기서 본다.
 */
type DetailTab = 'items' | 'history';

/** 이력 「구분」 칩 색 — 배포는 파랑, 실패 · 취소는 빨강, 나머지는 회색. */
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
  /* 아래 탭(시안 C) — 다른 요청을 고르면 「요청 품목」으로 돌아간다. */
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
  /**
   * 날짜만 바꾸는 저장인가 — 성공 토스트 문구가 갈린다. 쓰기 훅은 낸 때의 성공 처리를 부르므로 상태가
   * 아니라 참조에 둔다(같은 처리기에서 고친 상태는 그 처리에 보이지 않는다).
   */
  const pendingDateRef = useRef<string | null>(null);

  /* 응답이 바뀌면(저장 · 다시 불러오기) 입력을 다시 시드한다 — 렌더 중 갱신. */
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
  /* 출발 창고 후보는 W/O 공장의 생산 창고만(FR-010, G2 13). */
  const warehouses = useWorkOrderWarehouseOptions(
    scope === 'all' ? (request?.workOrderId ?? null) : null,
  );
  const destinations = useDestinationOptions(
    scope === 'all' ? (request?.destinationLocationId ?? null) : null,
  );
  /* LOT 줄 「위치」 칸 — 위치 코드마다 별칭을 받아 별칭이 있으면 별칭을 보인다(사용자 지시 2026-12-10). */
  const locationText = useLocationAliases(
    (detail.data?.lines ?? []).flatMap((line) =>
      (line.lots ?? []).flatMap((lot) =>
        lot.locationCode === undefined || lot.locationCode === null ? [] : [lot.locationCode],
      ),
    ),
  );

  /*
   * [요청 취소] — 상세 제목 줄 오른쪽 끝(사용자 지시 2026-12-09). 고칠 수 있는 요청(대기 · 배포)이거나, 집기만 하고 출고가 없는
   * 통째 요청(피처 021 설계 ⑧ — 서버가 거절하면 서버 문구)일 때만.
   */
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
    /*
     * 응답을 바로 상세로 둔다 — 진행 있음 요청이 미출고 0 이 되면 응답이 이미 완료(DONE)라 다시 받기 전에도
     * 그 상태로 바뀐다(서버 S9).
     */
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

  /* 422 휴일 — 경고 창을 띄우고, 확인하면 `acknowledgeHoliday` 를 실어 다시 보낸다. */
  if (dialog === 'date' && hasErrorCode(update.error, HOLIDAY_ACK_REQUIRED)) {
    setDialog('holiday');
  }

  const body = () => {
    if (detail.isError) {
      /* 상세에 맞는 문구 — 없는 번호(404)는 다시 불러도 풀리지 않는다(G2 5). */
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
    /* 피처 021 K-2 — 피킹이 시작된 통째 요청은 수량 칸을 읽기 전용으로(집기를 모두 취소하면 다시 열린다). */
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
        /* 피처 021 K-2 — 통째 요청은 집은 양이 있으면 수량도 못 고친다(집기를 모두 취소하면 풀린다). */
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
        /* 출고를 마친 요청은 안내 없이 둔다(사용자 지시 2026-12-09) — 미출고분을 닫았을 때만 그 사유를 알린다. */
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
      /* 400 을 알아듣게(서버 S9) — 출발 창고가 이 공장 생산 창고가 아님, 기출고 미만(RANGE). */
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
      /* 피처 021 — 통째 요청은 저장 거절이면 집기 취소 안내, 취소 거절이면 서버 문구. */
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
    /* 피처 021 — 생산 창고 W/O 출고 지시서(LOT 통째) 요청만 출고 예정 · 초과 · LOT 행 · 완료 기록을 보인다. */
    const wholeLot = request.wholeLot === true;
    /* 설계 ⑧ — 집기만 하고 출고가 없는 통째 요청은 피킹이 시작돼도 취소할 수 있다(서버가 거절하면 서버 문구). */
    const issued = isIssued(request);
    /*
     * 「들어오는 중」 — 자재 창고가 이 생산 창고로 보내는 중인 양 가운데 이 줄 몫(서버 `incomingQty` · 사용자 결정 2026-12-09).
     * 그런 줄이 있는 요청에만 칸을 낸다 — 생산 창고가 없는 공장 · 이미 다 있는 요청에 빈 칸을 늘리지 않는다.
     */
    const showIncoming = lines.some((line) => (line.incomingQty ?? 0) > 0);
    /*
     * 「이관 받음」 — 이 작업지시가 같은 라인의 앞 작업지시에서 이관 받은 양(서버 `transferredInQty` · 사용자 결정 2026-12-10).
     * 요청 수량은 소요 전량 그대로이고, 창고가 더 내보낼 양만 이만큼 준다. 이관 받은 것이 있는 요청에만 칸을 낸다.
     */
    const showTransferredIn = lines.some((line) => (line.transferredInQty ?? 0) > 0);
    /*
     * 「위치」 — LOT 줄의 위치(별칭이 있으면 별칭 · 사용자 지시 2026-12-10). LOT 줄은 LOT 통째 요청에만 있어 LOT 줄이 있을 때만
     * 칸을 낸다. 품목 줄의 위치 칸은 비운다(위치는 LOT 마다 다르다).
     */
    const showLocation = lines.some((line) => (line.lots ?? []).length > 0);

    return (
      <div className="material-issue-status-detail">
        {/* 완료 기록 띠는 상세 맨 위(사용자 지시 2026-12-09). */}
        {wholeLot && request.completion !== undefined && request.completion !== null ? (
          <CompletionBand completion={request.completion} />
        ) : null}
        {notice}
        {errorBanner}

        {/*
         * 요청 정보 — 이름표 | 값 격자 표(입고 관리 상세와 같은 표 · 사용자 지시 2026-12-09). 예전엔 W/O · 생산일 한 줄 글과
         * 이름표가 왼쪽에 붙는 목록이었다. 세 줄로 꽉 찬다 — [W/O 생산일 생산계획] [출고 작업일 출발 생산 창고] [출고 완료일 입고지].
         * 고칠 수 있는 요청(대기 · 배포)은 출고 작업일 [변경] · 출발 생산 창고 · 입고지를 칸 안에서 고친다.
         */}
        <DetailHead
          label={t.detail.headLabel}
          className="material-issue-status-head"
          cells={[
            { key: 'workOrder', label: t.columns.workOrder, value: request.workOrderNo },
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
              /* 날짜를 바꾸면 무엇이 되는지는 라벨 옆 ⓘ 로 — 늘 펼쳐 둘 문장은 아니다(관리웹 정리 시안 A). */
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
                  {/* 외곽선 없는 글자 단추 — 격자 표 줄 높이를 다른 줄과 같게(사용자 지시 2026-12-10). */}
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
              /* 출고 완료일 — 목록 열에서 옮겨 왔다(합친 탭의 목록은 좁다). 끝나지 않았으면 비운다. */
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

        {/* 아래 탭 — 요청 품목 | 이력 N(사용자 결정 2026-12-09 시안 C). 상세 길이가 이력 건수와 상관없이 고정된다. */}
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
                    {/* 요청 품목 — 테두리 상자 안 회색 머리줄 표(목록 · 입고 관리 상세 표와 같은 생김새). */}
                    <div className="material-issue-status-box">
                      <table
                        className="material-issue-status-lines"
                        aria-label={t.detail.lines.label}
                      >
                        <thead>
                          <tr>
                            <th scope="col">{t.detail.lines.itemCode}</th>
                            <th scope="col">{t.detail.lines.itemName}</th>
                            {showLocation ? <th scope="col">{t.detail.lines.location}</th> : null}
                            <th scope="col">
                              {t.detail.lines.requested}
                              {scope !== 'none' && !qtyLocked && (
                                <span className="required-mark" aria-hidden="true">
                                  {' *'}
                                </span>
                              )}
                            </th>
                            <th scope="col">{t.detail.lines.picked}</th>
                            {wholeLot ? (
                              <>
                                {/* 피처 021 — LOT 통째 요청은 출고 예정(출고 뒤에는 출고) · 초과를 보인다(시안 ④). */}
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
                                <td>
                                  <span className="material-issue-status-code">
                                    {itemText(line)}
                                  </span>
                                </td>
                                <td>{line.itemName}</td>
                                {showLocation ? <td /> : null}
                                <td data-align="end">
                                  {scope === 'none' || qtyLocked ? (
                                    <>
                                      <QtyWithPackageFit
                                        qty={formatQty(line.requestedQty)}
                                        note={
                                          line.requiredQty != null && line.packageQty != null
                                            ? messages.packageFit.detail(
                                                formatQty(line.requiredQty),
                                                formatQty(line.requestedQty),
                                                formatQty(line.packageQty),
                                                line.uomCode ?? '',
                                              )
                                            : null
                                        }
                                      />
                                    </>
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
                                  /* 위치 칸(LOT 줄이 있으면 늘 있음) 뒤 — 품목코드 · 품목명 · 위치 · 요청 · 집음 · 출고 예정. */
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
                      /* 403 · 오류는 「이력이 없습니다」가 아니다(G2 4). */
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
                      /* 일시 | 작업자 | 구분 | 내용 — 요청 품목 표와 같은 회색 머리줄 표(시안 C 안의 A 표). 최신이 위(서버 순서). */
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
                                  {/* 공장 현지 시각(G2 3) — 응답은 UTC 일 수 있다. */}
                                  <td data-align="center">{plantMinute(entry.occurredAt)}</td>
                                  <td>{entry.actorName ?? t.detail.systemActor}</td>
                                  <td data-align="center">
                                    <Chip size="sm" status={EVENT_TONE[entry.eventCode] ?? 'idle'}>
                                      {historyKind(entry)}
                                    </Chip>
                                  </td>
                                  <td>{content === '' ? '—' : content}</td>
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

        <div className="form-actions">
          {scope !== 'none' && !qtyLocked && (
            <>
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
            </>
          )}
        </div>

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
    <div className="material-issue-status-panel">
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

/** 고른 값이 후보 목록에 없으면(다른 공장 · 끈 창고) 그 이름을 맨 앞에 둔다 — 빈 칸으로 보이지 않게. */
const withCurrent = (
  options: { value: string; label: string }[],
  value: string,
  name: string | null | undefined,
): { value: string; label: string }[] =>
  value === '' || options.some((option) => option.value === value)
    ? options
    : [{ value, label: name ?? value }, ...options];
