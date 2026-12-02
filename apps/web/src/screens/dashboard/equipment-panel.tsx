import { Button, Chip, Dialog, Icon, Skeleton, type ChipStatus } from '@crefle/web-ui';
import type { DashboardEquipmentDetail, DashboardEquipmentStatusCode } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  ALL_LINES,
  EQUIPMENT_STATUS_ORDER,
  EQUIPMENT_TILE_PREVIEW_COUNT,
  sortForBoard,
  effectiveLine,
  filterByLine,
  toLineOptions,
  toStoppedItems,
  type EquipmentItemView,
  type EquipmentView,
} from './equipment';
import { useDashboardEquipmentDetail } from './queries';
import { formatFigure } from './types';
import { useGridColumns } from './use-grid-columns';
import { EmptyLine, KpiTile, Panel, RankBars, StackedBar100 } from './viz';

const t = messages.dashboard.equipment;

/**
 * 상태별 표시 톤. **색만으로 말하지 않는다** — 칩 · 타일에는 늘 상태 이름이 함께 선다.
 * 비가동(계획정지 · 비근무)은 고장이 아니라 예정된 멈춤이라 경고색을 쓰지 않는다.
 */
export const EQUIPMENT_STATUS_TONE: Record<DashboardEquipmentStatusCode, ChipStatus> = {
  RUNNING: 'success',
  STOPPED: 'error',
  WAITING: 'warning',
  CHANGEOVER: 'info',
  IDLE: 'idle',
};

export const formatElapsed = (minutes: number | null): string =>
  minutes === null ? t.none : t.elapsedText(Math.floor(minutes / 60), minutes % 60);

export const formatDefectRate = (rate: number | null): string =>
  rate === null ? t.none : t.percent(formatFigure(rate));

export const formatCycleTime = (seconds: number | null): string =>
  seconds === null ? t.none : t.seconds(formatFigure(seconds));

/** 사유 — 가동 중인 설비에는 사유가 없다. 멈췄는데 사유가 없으면 「없음」이 아니라 「미등록」이다. */
export const describeReason = (item: EquipmentItemView): string =>
  item.statusCode === 'RUNNING' ? t.none : (item.reasonName ?? t.reasonUnknown);

const StatusChip = ({ statusCode }: { statusCode: DashboardEquipmentStatusCode }) => (
  <Chip size="sm" status={EQUIPMENT_STATUS_TONE[statusCode]}>
    {t.status[statusCode]}
  </Chip>
);

/**
 * 마지막 입력이 포인터(마우스 · 터치)였나. **Esc 는 셈하지 않는다** — 창을 닫는 키라, 마우스로 연 창을 Esc 로
 * 닫았을 때 브라우저가 키보드 입력으로 보고 돌아온 타일에 포커스 링을 그린다(사용자 보고 2026-10-16).
 */
export const usePointerInput = (): RefObject<boolean> => {
  const ref = useRef(false);

  useEffect(() => {
    const onPointer = () => {
      ref.current = true;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') ref.current = false;
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey, true);

    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);

  return ref;
};

/**
 * 타일 마우스 올림 글 — 타일 본문은 좁아 「NG 40 · C/T 20초」로 줄여 쓰지만, 여기서는 풀어 쓴 용어로 적는다
 * (사용자 지정 용어 2026-10-16).
 */
const tileTitleOf = (item: EquipmentItemView): string =>
  [
    item.equipmentCode,
    `${t.equipmentType} ${item.tonnage ?? t.none}`,
    `${t.statusColumn} ${t.status[item.statusCode]}`,
    ...(item.statusCode === 'RUNNING'
      ? [
          `${t.ngQty} ${formatFigure(item.todayNgQty)} EA`,
          `${t.defectRate} ${formatDefectRate(item.defectRate)}`,
          `${t.standardCycleTime} ${formatCycleTime(item.standardCycleTimeSec)}`,
        ]
      : [
          `${t.reason} ${describeReason(item)}`,
          `${t.elapsed} ${formatElapsed(item.elapsedMinutes)}`,
        ]),
  ].join('\n');

/**
 * 포인터로 연 창을 닫아 포커스만 돌아온 단추에 `data-pointer-focus` 를 단다 — CSS 가 그때 포커스 링을 숨긴다.
 * 키보드로 열었거나 다른 키를 누르면 링을 보인다. 설비 타일 · 가동 외 설비 줄이 함께 쓴다.
 */
export const pointerFocusProps = (pointerInput: RefObject<boolean>) => ({
  onFocus: (event: FocusEvent<HTMLButtonElement>) => {
    event.currentTarget.toggleAttribute('data-pointer-focus', pointerInput.current);
  },
  onBlur: (event: FocusEvent<HTMLButtonElement>) => {
    event.currentTarget.removeAttribute('data-pointer-focus');
  },
  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'Escape') event.currentTarget.removeAttribute('data-pointer-focus');
  },
});

interface EquipmentTileProps {
  item: EquipmentItemView;
  onOpen: (item: EquipmentItemView) => void;
  /** `usePointerInput` — 포인터로 연 상세를 닫고 포커스가 돌아올 때 링을 숨긴다. */
  pointerInput: RefObject<boolean>;
}

/**
 * 호기 타일(⭐ 사용자 지시 2026-10-16 — 높이 · 줄 수 통일). 1줄 = 호기(굵게, 넘치면 말줄임 · 전체는 `title`과
 * 상세) + 톤수 · 2줄 = 상태(색 + 글자, 가동도) · 3줄 = 금일 생산(강조) · 4줄 = 가동이면 NG · 불량률 · C/T,
 * 아니면 사유 · 경과. 멈춘 호기는 상태 색 바탕 · 왼쪽 띠로 격자에서 먼저 보인다. 타일 전체가 단추다.
 */
const EquipmentTile = ({ item, onOpen, pointerInput }: EquipmentTileProps) => {
  const running = item.statusCode === 'RUNNING';

  return (
    <li>
      <button
        type="button"
        className={`dash-eq-tile dash-eq-${item.statusCode.toLowerCase()}`}
        onClick={() => {
          onOpen(item);
        }}
        /*
         * 닫힌 창이 포커스를 타일로 돌려준다(DS Dialog · 접근성상 유지). 포인터로 열었으면 그때 링을 숨기고,
         * 키보드로 열었거나 다른 키를 누르면 링을 보인다(`.dash-eq-tile[data-pointer-focus]`).
         */
        {...pointerFocusProps(pointerInput)}
        aria-label={t.openDetail(item.equipmentCode)}
        title={tileTitleOf(item)}
      >
        <span className="dash-eq-head">
          <span className="dash-eq-code">{item.equipmentCode}</span>
          <span className="dash-eq-type">{item.tonnage ?? t.none}</span>
        </span>
        <span className="dash-eq-state">
          <StatusChip statusCode={item.statusCode} />
          {!running && <span className="dash-eq-line">{formatElapsed(item.elapsedMinutes)}</span>}
        </span>
        <span className="dash-eq-qty">
          {formatFigure(item.todayTotalQty)}
          <span className="dash-kpi-unit">EA</span>
        </span>
        <span className="dash-eq-line dash-eq-one-line">
          {running
            ? `${t.ngLine(formatFigure(item.todayNgQty), formatDefectRate(item.defectRate))} · ${t.cycleLine(formatCycleTime(item.standardCycleTimeSec))}`
            : describeReason(item)}
        </span>
      </button>
    </li>
  );
};

const formatDuration = (ms: number | null): string =>
  ms === null ? t.none : formatElapsed(Math.round(ms / 60_000));

const signed = (value: number): string =>
  value > 0 ? `+${formatFigure(value)}` : formatFigure(value);

const qtyText = (value: number): string => `${formatFigure(value)} EA`;

interface EquipmentDetailDialogProps {
  item: EquipmentItemView | null;
  onClose: () => void;
}

/** 상세 항목 하나 — 이름 바로 아래 값(시선 이동을 짧게). `wide` 는 줄 전체 폭(긴 값). */
const Fact = ({
  label,
  children,
  wide = false,
  strong = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
  strong?: boolean;
}) => (
  <div className={wide ? 'dash-fact dash-fact-wide' : 'dash-fact'}>
    <dt>{label}</dt>
    <dd className={strong ? 'dash-fact-strong' : undefined}>{children}</dd>
  </div>
);

/**
 * 머리 보조 줄 — 생산 라인 · 설비 종류. 설비 이름은 코드 · 라인 이름과 다를 때만 앞에 붙인다(같으면 같은 말의
 * 되풀이다). 값이 없는 항목은 뺀다.
 */
const detailSubOf = (item: EquipmentItemView): string => {
  const name = item.equipmentName.trim();
  const showName = name !== '' && name !== item.equipmentCode && name !== item.productionLineName;

  return [showName ? name : null, item.productionLineName, item.tonnage]
    .filter((part): part is string => part !== null && part !== '')
    .join(' · ');
};

/** 상세 묶음 — 제목(+ 보조 줄)과 본문. 묶음 구분은 간격으로(구분선 없음). */
const DetailSection = ({
  title,
  sub,
  info,
  children,
}: {
  title: string;
  sub?: string;
  /** 수를 바르게 읽으려면 알아 둘 규칙 — 제목 옆 ⓘ 로 둔다(관리웹 정리 시안 A). */
  info?: string;
  children: ReactNode;
}) => (
  <section aria-label={title} className="dash-detail-section">
    {/* ⓘ 는 제목 밖에 둔다 — 문장이 제목의 이름에 섞이면 안 된다. */}
    {info === undefined ? (
      <h3 className="dash-detail-title">{title}</h3>
    ) : (
      <div className="info-label">
        <h3 className="dash-detail-title">{title}</h3>
        <InfoTip text={info} />
      </div>
    )}
    {sub !== undefined && <p className="dash-detail-sub dash-detail-lead">{sub}</p>}
    {children}
  </section>
);

/** 작업지시 진도 막대 — 대시보드 순위 막대와 같은 트랙 · 막대. */
const ProgressBar = ({ rate }: { rate: number | null }) => (
  <span className="dash-rank-track dash-detail-progress" aria-hidden="true">
    <span
      className="dash-rank-bar dash-rank-bar-top"
      style={{ width: `${String(Math.min(100, Math.max(0, rate ?? 0)))}%` }}
    />
  </span>
);

/**
 * 호기 상세(⭐ 사용자 지시 2026-10-16 정보 위계 · 2026-11-10 #251 보강).
 *
 * 머리: 설비 코드 + 상태 배지, 그 아래 설비 이름 · 라인 · 설비 종류. 본문 맨 위는 대시보드 KPI 칸과 같은 요약 띠(오늘
 * 생산량 · 불량률 · 가동률 · 상태 지속 시간) — 숫자를 먼저 읽게 한다. 아래는 두 열: 왼쪽 「무엇을 만드나」(현재 작업 ·
 * 금형 · 진도, 표준 C/T 기준 생산량), 오른쪽 「어떻게 돌았나」(가동 시간 분포, 작업 중 정지 사유, 불량 유형). 막대는 대시보드
 * 순위 막대 · 100% 누적 막대 부품 그대로다. 서버 상세(#251)를 못 받았으면 그 칸만 「불러오는 중」 · 「다시 시도」.
 * 닫기는 오른쪽 위 X · ESC · 바깥 누르기(DS Dialog 기본 그대로).
 */
const EquipmentDetailDialog = ({ item, onClose }: EquipmentDetailDialogProps) => {
  const sub = item === null ? '' : detailSubOf(item);
  /* 금형 · 진도 · 시간 · 불량 유형 · 정지 사유(omf-all-around#251) — 창이 열렸을 때만 부른다. */
  const detail = useDashboardEquipmentDetail(item?.equipmentId ?? null);
  const extra = detail.data;
  const pending = (
    <p className="dash-detail-none" aria-live="polite">
      {detail.isPending ? t.detailLoading : t.detailFailed}
    </p>
  );
  const since = item === null ? null : formatPlantDateTime(item.statusSince);
  /*
   * 오늘 수량 — 상세를 받으면 상세 값(실적에 설비가 비었으면 세션 설비로 센 값)을 쓴다. 창 안의 「실제 생산」 막대 · 불량 유형과
   * 같은 기준이어야 한다. 받기 전에는 현황판 타일 값.
   */
  const output =
    extra !== undefined
      ? extra.output
      : {
          totalQty: item?.todayTotalQty ?? 0,
          ngQty: item?.todayNgQty ?? 0,
          defectRate: item?.defectRate ?? null,
        };
  const time = extra?.time;
  const timeEntries =
    time === undefined
      ? []
      : [
          { key: 'running', label: t.runningTime, value: time.runningMs },
          { key: 'stopped', label: t.stoppedInWork, value: time.stoppedMs },
          ...(time.noWorkMs === null
            ? []
            : [{ key: 'noWork', label: t.noWorkTime, value: time.noWorkMs }]),
        ];

  return (
    <Dialog
      open={item !== null}
      onClose={onClose}
      /* X 대신 아래 [닫기](팝업 통일 · omf-all-around#378). */
      showCloseButton={false}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
      title={
        item === null ? undefined : (
          <span className="dash-detail-head">
            <span className="dash-detail-head-row">
              <span className="dash-detail-code">{item.equipmentCode}</span>
              <StatusChip statusCode={item.statusCode} />
            </span>
            {sub !== '' && <span className="dash-detail-sub">{sub}</span>}
          </span>
        )
      }
      size="lg"
      className="dialog-icon-view dash-detail-dialog"
    >
      {item !== null && (
        <div className="dash-detail">
          <div className="dash-kpis dash-detail-kpis">
            <KpiTile label={t.todayQty} value={formatFigure(output.totalQty)} unit="EA">
              {extra !== undefined && <span>{t.goodNote(formatFigure(extra.output.goodQty))}</span>}
            </KpiTile>
            <KpiTile
              label={t.defectRate}
              value={output.defectRate === null ? t.none : formatFigure(output.defectRate)}
              unit={output.defectRate === null ? undefined : '%'}
            >
              <span>{t.ngNote(formatFigure(output.ngQty))}</span>
            </KpiTile>
            <KpiTile
              label={t.availabilityRate}
              value={
                time === undefined || time.availabilityRate === null
                  ? t.none
                  : formatFigure(time.availabilityRate)
              }
              unit={time === undefined || time.availabilityRate === null ? undefined : '%'}
            >
              {time !== undefined && <span>{t.runningNote(formatDuration(time.runningMs))}</span>}
            </KpiTile>
            <KpiTile label={t.elapsed} value={formatElapsed(item.elapsedMinutes)}>
              {item.statusCode !== 'RUNNING' && <span>{describeReason(item)}</span>}
              {since !== null && <span>{t.sinceNote(since)}</span>}
            </KpiTile>
          </div>
          {detail.isError && (
            <div className="dash-lots-state" role="alert">
              <span>{t.detailFailed}</span>
              <Button
                variant="outlined"
                size="sm"
                onClick={() => {
                  void detail.refetch();
                }}
              >
                {messages.common.retry}
              </Button>
            </div>
          )}
          <div className="dash-detail-columns">
            <div className="dash-detail-column">
              <DetailSection title={t.groupWork}>
                {item.currentWorkOrderNo === null ? (
                  <p className="dash-detail-none">{t.noWork}</p>
                ) : (
                  <dl className="dash-facts">
                    <Fact label={t.workOrder} wide>
                      <span className="dash-nowrap">{item.currentWorkOrderNo}</span>
                    </Fact>
                    <Fact label={t.item} wide>
                      {item.currentItemCode === null
                        ? t.none
                        : `${item.currentItemCode} ${item.currentItemName ?? ''}`.trim()}
                    </Fact>
                    {extra?.workOrder != null && (
                      <Fact label={t.progress} wide>
                        <span className="dash-detail-progress-row">
                          <ProgressBar rate={extra.workOrder.progressRate} />
                          <span>
                            {t.progressValue(
                              formatFigure(extra.workOrder.producedQty),
                              formatFigure(extra.workOrder.orderQty),
                              formatDefectRate(extra.workOrder.progressRate),
                            )}
                          </span>
                        </span>
                      </Fact>
                    )}
                  </dl>
                )}
                <dl className="dash-facts dash-facts-after">
                  {extra?.mold != null && (
                    <Fact label={t.mold} wide>
                      {t.moldValue(
                        extra.mold.moldCode,
                        extra.mold.moldName,
                        formatFigure(extra.mold.cavityCount),
                      )}
                    </Fact>
                  )}
                  <Fact label={t.standardCycleTime}>
                    {formatCycleTime(item.standardCycleTimeSec)}
                  </Fact>
                </dl>
              </DetailSection>
              <DetailSection title={t.groupStandard}>
                {extra === undefined ? (
                  pending
                ) : extra.standardOutput.expectedQty === null ? (
                  <p className="dash-detail-none">{t.none}</p>
                ) : (
                  <>
                    <RankBars
                      entries={[
                        {
                          key: 'standard',
                          label: t.standardQty,
                          value: extra.standardOutput.expectedQty,
                        },
                        { key: 'actual', label: t.actualQty, value: extra.output.totalQty },
                      ]}
                      formatValue={qtyText}
                      showShare={false}
                    />
                    {extra.standardOutput.differenceQty !== null && (
                      <p className="dash-detail-sub">
                        {t.differenceLine(signed(extra.standardOutput.differenceQty))}
                      </p>
                    )}
                  </>
                )}
                {extra !== undefined && extra.standardOutput.excludedSessionCount > 0 && (
                  <p className="dash-detail-none">
                    {t.excludedSessions(formatFigure(extra.standardOutput.excludedSessionCount))}
                  </p>
                )}
              </DetailSection>
            </div>
            <div className="dash-detail-column">
              <DetailSection title={t.groupTime} sub={t.groupTimeSub}>
                {extra === undefined ? (
                  pending
                ) : timeEntries.every((entry) => entry.value <= 0) ? (
                  <p className="dash-detail-none">{t.none}</p>
                ) : (
                  <StackedBar100 entries={timeEntries} formatValue={formatDuration} />
                )}
              </DetailSection>
              <DetailSection title={t.groupStops}>
                {extra === undefined ? (
                  pending
                ) : extra.stopReasons.length === 0 ? (
                  <p className="dash-detail-none">{t.stopsEmpty}</p>
                ) : (
                  <RankBars
                    entries={extra.stopReasons.map((reason) => ({
                      key: `reason:${reason.reasonCode ?? ''}`,
                      label: reason.reasonName ?? t.reasonUnknown,
                      value: reason.durationMs,
                    }))}
                    formatValue={formatDuration}
                    showShare={false}
                  />
                )}
              </DetailSection>
              {/* 설비가 비어 있는 실적이 빠진다는 사실은 제목 옆 ⓘ 로(관리웹 정리 시안 A). */}
              <DetailSection title={t.groupDefects} info={t.unassignedNote}>
                {extra === undefined ? (
                  pending
                ) : (
                  <>
                    {extra.defectTypes.length === 0 ? (
                      <p className="dash-detail-none">{t.defectsEmpty}</p>
                    ) : (
                      <RankBars
                        entries={extra.defectTypes.map((defect) => ({
                          key: String(defect.defectCodeId),
                          label: defect.defectName,
                          value: defect.qty,
                        }))}
                        formatValue={qtyText}
                        showShare={false}
                      />
                    )}
                    {extra.untypedNgQty > 0 && (
                      <p className="dash-detail-none">
                        {t.untypedQty(formatFigure(extra.untypedNgQty))}
                      </p>
                    )}
                  </>
                )}
              </DetailSection>
            </div>
          </div>
        </div>
      )}
    </Dialog>
  );
};

export interface EquipmentPanelProps {
  view: EquipmentView | null;
  isLoading: boolean;
  /** 첫 조회가 실패해 보일 값이 없다. 재시도는 화면 위 오류 배너가 맡는다. */
  isFailed: boolean;
}

/** 섹션 없음 · 첫 조회 실패 · 불러오는 중을 가른다. 그리는 것이 있으면 `null`. */
const gate = ({ view, isLoading, isFailed }: EquipmentPanelProps) => {
  if (isLoading) return <Skeleton variant="rect" height="16rem" />;
  if (view === null) {
    return <EmptyLine live text={isFailed ? t.failed : t.absent} />;
  }

  return null;
};

/**
 * 설비 가동 현황(omf-all-around#111 · ⭐ 사용자 지시 2026-10-16, 시안 v1.3 기준 재구성) — 라인 구분 ·
 * 상태 범례 대수 · 호기 타일. 라인 구분은 **화면 안의 거름**이다(조회 조건이 아니다 · 주소에 넣지 않는다).
 * 범례 대수는 고른 라인 기준이다 — 고른 범위의 타일과 숫자가 맞아야 한다.
 */
export const EquipmentBoard = (props: EquipmentPanelProps) => {
  const [line, setLine] = useState<string>(ALL_LINES);
  const [openedId, setOpenedId] = useState<number | null>(null);
  const [isAllOpen, setIsAllOpen] = useState(false);
  const gridRef = useRef<HTMLUListElement>(null);
  const pointerInput = usePointerInput();
  const blocked = gate(props);
  const { view } = props;
  const columns = useGridColumns(gridRef, 4, view !== null && view.items.length > 0);

  const body = (() => {
    if (blocked !== null || view === null) return blocked;
    if (view.items.length === 0) {
      return <EmptyLine live text={t.empty} />;
    }

    const lineOptions = toLineOptions(view.items);
    const activeLine = effectiveLine(lineOptions, line);
    const shown = sortForBoard(filterByLine(view.items, activeLine));
    /*
     * 기본 12대, 좁아서 열이 줄면 「2행 수준」으로 끊는다(6열 → 12 · 4열 → 8 · 3열 → 6 · 2열 → 4). 본문 안
     * 스크롤을 만들지 않는다 — 나머지는 「전체 설비 보기」 창에서.
     */
    const previewCount = Math.min(EQUIPMENT_TILE_PREVIEW_COUNT, Math.max(columns, 1) * 2);
    const preview = shown.slice(0, previewCount);
    /* 자동 갱신으로 목록이 바뀌어도 상세는 그 호기의 새 값을 보인다 — 열 때의 사본을 붙들지 않는다. */
    const opened = view.items.find((item) => item.equipmentId === openedId) ?? null;
    const openTile = (target: EquipmentItemView): void => {
      setOpenedId(target.equipmentId);
    };

    return (
      <>
        <div className="dash-eq-toolbar">
          <div className="dash-segment" role="group" aria-label={t.line}>
            {[{ value: ALL_LINES, label: t.allLines }, ...lineOptions].map((option) => (
              <Chip
                key={option.value}
                variant="filter"
                size="sm"
                selected={option.value === activeLine}
                onSelectedChange={() => {
                  setLine(option.value);
                }}
              >
                {`${option.label} ${formatFigure(filterByLine(view.items, option.value).length)}`}
              </Chip>
            ))}
          </div>
          <StatusLegend items={shown} />
        </div>
        {shown.length === 0 ? (
          <EmptyLine live text={t.lineEmpty} />
        ) : (
          <>
            <ul ref={gridRef} className="dash-eq-grid">
              {preview.map((item) => (
                <EquipmentTile
                  key={item.equipmentId}
                  item={item}
                  onOpen={openTile}
                  pointerInput={pointerInput}
                />
              ))}
            </ul>
            <div className="dash-eq-footer">
              <span className="dash-eq-shown">
                {t.shownOf(formatFigure(shown.length), formatFigure(preview.length))}
              </span>
              {shown.length > preview.length && (
                <Button
                  variant="text"
                  size="sm"
                  className="dash-panel-action"
                  trailingIcon={<Icon name="arrow_forward" size={16} />}
                  onClick={() => {
                    setIsAllOpen(true);
                  }}
                >
                  {t.showAll}
                </Button>
              )}
            </div>
          </>
        )}
        {/*
         * 전체 설비 보기 — 대시보드 본문에 펼치지 않고 창으로 연다. 지금 고른 라인 · 같은 정렬 그대로이고,
         * 타일을 누르면 같은 상세 창이 그 위에 열린다. 닫아도 대시보드의 라인 선택은 그대로다.
         */}
        <AllEquipmentDialog
          open={isAllOpen}
          items={shown}
          onClose={() => {
            setIsAllOpen(false);
          }}
          onOpenTile={openTile}
          pointerInput={pointerInput}
        />
        <EquipmentDetailDialog
          item={opened}
          onClose={() => {
            setOpenedId(null);
          }}
        />
      </>
    );
  })();

  return (
    <Panel
      title={t.boardTitle}
      sub={view === null ? undefined : t.boardSub(view.totalCount)}
      tag={t.tagLive}
      className="dash-span-wide"
    >
      {body}
    </Panel>
  );
};

/** 「전체 설비 보기」 창 — 설비 가동 현황의 전체 설비 타일. */
const AllEquipmentDialog = ({
  open,
  items,
  onClose,
  onOpenTile,
  pointerInput,
}: {
  open: boolean;
  items: readonly EquipmentItemView[];
  onClose: () => void;
  onOpenTile: (item: EquipmentItemView) => void;
  pointerInput: RefObject<boolean>;
}) => (
  <Dialog
    open={open}
    onClose={onClose}
    /* X 대신 아래 [닫기](팝업 통일 · omf-all-around#378). */
    showCloseButton={false}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {messages.common.close}
      </Button>
    }
    title={t.allTitle(formatFigure(items.length))}
    size="lg"
    className="dialog-icon-view dash-eq-all-dialog"
  >
    {/* 열 때만 그린다 — 닫힌 창이 120대 타일을 미리 들고 있지 않게. */}
    {open && (
      <>
        <StatusLegend items={items} />
        <ul className="dash-eq-grid dash-eq-grid-all">
          {items.map((item) => (
            <EquipmentTile
              key={item.equipmentId}
              item={item}
              onOpen={onOpenTile}
              pointerInput={pointerInput}
            />
          ))}
        </ul>
      </>
    )}
  </Dialog>
);

/** 가동 외 설비 현황 — 그룹마다 이만큼만 보이고 나머지는 「외 n대」로 전체 설비 보기 창(사용자 결정 2026-10-16). */
/** 묶음마다 보이는 설비 수(가장 오래 멈춘 설비) — 나머지는 「다른 설비 n대 보기」 팝업(사용자 지시 2026-10-19). */
export const STOPPED_GROUP_SHOWN = 1;

/** 상태별 대수 — 고른 범위(라인) 기준. 필터와 떨어진 오른쪽에 선다. */
const StatusLegend = ({ items }: { items: readonly EquipmentItemView[] }) => (
  <ul className="dash-eq-legend" aria-label={t.legend}>
    {EQUIPMENT_STATUS_ORDER.map((code) => (
      <li key={code}>
        <span className={`dash-dot dash-dot-${EQUIPMENT_STATUS_TONE[code]}`} aria-hidden="true" />
        {t.status[code]}{' '}
        <strong>{formatFigure(items.filter((item) => item.statusCode === code).length)}</strong>
      </li>
    ))}
  </ul>
);

/**
 * 「외 n대」 창(⭐ 사용자 지시 2026-10-16) — 그 그룹에서 목록에 보이지 않은 설비만, 카드가 아닌 목록으로.
 * 머리 = 「정지 설비」 + 「추가 설비 n대」, 본문 = 설비명(종류는 아래 작게) · 사유 · 경과 시간(오른쪽).
 * 상태는 제목에 있으니 줄마다 배지를 되풀이하지 않는다. 줄을 누르면 같은 상세 창. 크기는 내용을 따른다.
 */
const StoppedMoreDialog = ({
  statusCode,
  items,
  onClose,
  onOpenRow,
  pointerInput,
}: {
  statusCode: DashboardEquipmentStatusCode | null;
  items: readonly EquipmentItemView[];
  onClose: () => void;
  onOpenRow: (item: EquipmentItemView) => void;
  pointerInput: RefObject<boolean>;
}) => (
  <Dialog
    open={statusCode !== null && items.length > 0}
    onClose={onClose}
    /* X 대신 아래 [닫기](팝업 통일 · omf-all-around#378). */
    showCloseButton={false}
    footer={
      <Button variant="outlined" onClick={onClose}>
        {messages.common.close}
      </Button>
    }
    title={
      statusCode === null ? undefined : (
        <span className="dash-detail-head">
          <span className="dash-detail-head-row">
            <span
              className={`dash-dot dash-dot-${EQUIPMENT_STATUS_TONE[statusCode]}`}
              aria-hidden="true"
            />
            {t.stoppedGroupCaption(t.status[statusCode])}
          </span>
          <span className="dash-detail-sub">{t.stoppedMoreCount(formatFigure(items.length))}</span>
        </span>
      )
    }
    /* 열 폭을 넉넉히(사용자 지시 2026-10-19) — 한 단계 큰 창. */
    size="lg"
    className="dialog-icon-view dash-stopped-more-dialog"
  >
    {statusCode !== null && (
      <div className="dash-more-list">
        <div className="dash-more-colhead" aria-hidden="true">
          <span>{t.stoppedEquipmentColumn}</span>
          <span>{t.stoppedReasonColumn}</span>
          <span>{t.stoppedElapsedColumn}</span>
        </div>
        <ul aria-label={t.stoppedGroupCaption(t.status[statusCode])}>
          {items.map((item) => (
            <li key={item.equipmentId}>
              <button
                type="button"
                className="dash-more-row"
                {...pointerFocusProps(pointerInput)}
                aria-label={`${t.openDetail(item.equipmentCode)} · ${describeReason(item)} · ${formatElapsed(item.elapsedMinutes)}`}
                onClick={() => {
                  onOpenRow(item);
                }}
              >
                <span className="dash-more-name">
                  <span className="dash-more-code">{item.equipmentCode}</span>
                  {item.tonnage !== null && <span className="dash-more-type">{item.tonnage}</span>}
                </span>
                <span
                  className={
                    item.reasonName === null
                      ? 'dash-more-reason dash-more-reason-none'
                      : 'dash-more-reason'
                  }
                >
                  {describeReason(item)}
                </span>
                <span className="dash-more-elapsed">{formatElapsed(item.elapsedMinutes)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    )}
  </Dialog>
);

/**
 * 가동 외 설비 현황(⭐ 사용자 결정 2026-10-16 — 이름 · 행 구성 · 그룹당 3행) — 정지 · 대기 · 교체 · 비가동 그룹,
 * 그룹 머리는 배지 + 대수 한 줄. 줄 = 설비 코드(굵게, 설비 종류는 옆에 작게) · 상태 사유(최대 2줄) · 경과 시간
 * (오른쪽 같은 폭). 그룹 안에서는 **오래 멈춘 것부터**, 3행을 넘으면 「외 n대」로 전체 설비 보기 창을 연다.
 * 줄을 누르면 설비 가동 현황과 같은 상세 창. 공장 전체 기준이다(라인 구분과 상관없다).
 */
export const StoppedPanel = (props: EquipmentPanelProps) => {
  const [openedId, setOpenedId] = useState<number | null>(null);
  /* 「다른 설비 n대 보기」를 누른 묶음 — 그 묶음에서 보이지 않은 설비만 팝업으로(⭐ 사용자 지시 2026-10-19). */
  const [moreCode, setMoreCode] = useState<DashboardEquipmentStatusCode | null>(null);
  const pointerInput = usePointerInput();
  const blocked = gate(props);
  const { view } = props;

  const body = (() => {
    if (blocked !== null || view === null) return blocked;

    const stopped = toStoppedItems(view.items);
    if (stopped.length === 0) {
      return <EmptyLine text={t.stoppedEmpty} />;
    }

    const opened = view.items.find((item) => item.equipmentId === openedId) ?? null;
    const openTile = (target: EquipmentItemView): void => {
      setOpenedId(target.equipmentId);
    };
    /* ⭐ 설비가 없는 상태도 「0대」로 묶음을 보인다(사용자 지시 2026-10-19 「비가동이라도 0대로」). */
    const groups = EQUIPMENT_STATUS_ORDER.filter((code) => code !== 'RUNNING').map((code) => ({
      code,
      rows: stopped.filter((item) => item.statusCode === code),
    }));

    const moreGroup = groups.find((group) => group.code === moreCode);
    const moreRows = moreGroup === undefined ? [] : moreGroup.rows.slice(STOPPED_GROUP_SHOWN);

    return (
      <>
        <div className="dash-stopped">
          <div className="dash-stopped-colhead" aria-hidden="true">
            <span>{t.stoppedElapsedColumn}</span>
          </div>
          {groups.map(({ code, rows }) => {
            const shown = Math.min(STOPPED_GROUP_SHOWN, rows.length);
            const hidden = rows.length - shown;

            return (
              <section key={code} className="dash-stopped-group" aria-label={t.status[code]}>
                {/*
                 * ⭐ 묶음 머리 = 배지 + 대수, 줄 = 설비 · 「종류 · 사유」 | 경과 시간 · 「다른 설비 n대 보기」(같은 줄 칸 ·
                 * 사용자 지시 2026-10-19). 단추를 누르면 그 묶음의 나머지 설비 팝업.
                 */}
                <div className="dash-stopped-head">
                  <StatusChip statusCode={code} />
                  <span className="dash-stopped-count">
                    {formatFigure(rows.length)}
                    {t.countUnit}
                  </span>
                </div>
                {rows.length > 0 && (
                  <ul
                    className="dash-stopped-list"
                    aria-label={t.stoppedGroupCaption(t.status[code])}
                  >
                    {rows.slice(0, shown).map((item, rowIndex) => (
                      <li key={item.equipmentId} className="dash-stopped-row">
                        <button
                          type="button"
                          className="dash-stopped-button"
                          {...pointerFocusProps(pointerInput)}
                          aria-label={`${t.openDetail(item.equipmentCode)} · ${describeReason(item)} · ${formatElapsed(item.elapsedMinutes)}`}
                          onClick={() => {
                            openTile(item);
                          }}
                        >
                          <span className="dash-stopped-code">{item.equipmentCode}</span>
                          <span className="dash-stopped-meta">
                            {item.tonnage !== null && item.tonnage !== '' && (
                              <>
                                <span className="dash-stopped-type">{item.tonnage}</span>
                                {' · '}
                              </>
                            )}
                            <span
                              className={
                                item.reasonName === null
                                  ? 'dash-stopped-reason dash-stopped-reason-none'
                                  : 'dash-stopped-reason'
                              }
                            >
                              {describeReason(item)}
                            </span>
                          </span>
                        </button>
                        <span className="dash-stopped-elapsed" aria-hidden="true">
                          {formatElapsed(item.elapsedMinutes)}
                        </span>
                        {rowIndex === 0 && hidden > 0 && (
                          <Button
                            variant="text"
                            size="sm"
                            className="dash-stopped-more"
                            trailingIcon={
                              <Icon name="chevron_right" size={18} aria-hidden="true" />
                            }
                            onClick={() => {
                              setMoreCode(code);
                            }}
                          >
                            {t.stoppedMore(formatFigure(hidden))}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
        <StoppedMoreDialog
          statusCode={moreRows.length > 0 ? moreCode : null}
          items={moreRows}
          onClose={() => {
            setMoreCode(null);
          }}
          onOpenRow={openTile}
          pointerInput={pointerInput}
        />
        <EquipmentDetailDialog
          item={opened}
          onClose={() => {
            setOpenedId(null);
          }}
        />
      </>
    );
  })();

  /*
   * ⭐ 높이는 옆 「설비 가동 현황」을 따라간다(`.dash-fit` 크기 봉쇄) — 넘치면 이 카드 안에서만 스크롤하고
   * 행 높이를 늘리지 않는다(사용자 지시 2026-10-19).
   */
  return (
    <Panel title={t.stoppedTitle} tag={t.tagLive} className="dash-fit dash-stopped-panel">
      {body}
    </Panel>
  );
};
