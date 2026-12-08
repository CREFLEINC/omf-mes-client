import { Chip, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { JSX, ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { splitCodeName } from '../../patterns/split-code-name';
import type { WorkOrderCloseCompletionJudgment } from './close-readiness';
import type { WorkOrderCloseDetailFact } from './queries';

const t = messages.workOrderClose.detailSummary;

const JUDGMENT_STATUS = {
  UNDER: 'error',
  OVER: 'warning',
  NORMAL: 'success',
} as const satisfies Record<WorkOrderCloseCompletionJudgment, 'error' | 'warning' | 'success'>;

export type WorkOrderCloseDetailSummaryState =
  | { kind: 'CHECKING' }
  | { kind: 'UNAVAILABLE'; content: ReactNode }
  | { kind: 'RESOLVED'; detail: WorkOrderCloseDetailFact; unitLabel: string | null };

export interface WorkOrderCloseDetailSummaryPaneProps {
  state: WorkOrderCloseDetailSummaryState;
  /** 상태 코드 → 이름(목록 상태 열과 같은 이름). */
  statusLabel?: (statusCode: string) => string;
  /** 생산라인 번호 → 「코드 · 이름」. 모르면 그 사실을 적는 문구. */
  lineLabel?: (productionLineId: number) => string;
  /** 응답에 품목코드 · 품목명이 없을 때 쓰는 「코드 · 이름」(목록이 품목 마스터로 푼 값). */
  itemLabel?: string | null;
}

const QTY_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const quantity = (value: number): string => QTY_FORMAT.format(value);

const formatAchievementRate = (rate: number): string =>
  `${new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1, useGrouping: false }).format(rate * 100)}${t.units.percent}`;

const blankOr = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? t.values.blank : value;

/* 계획 기간 — 「시작 ~ 종료」. 플렉스 칸 안에서 「~」 뒤 띄어쓰기가 사라지지 않게 글 한 덩어리로 둔다. */
const plannedPeriod = (detail: WorkOrderCloseDetailFact): ReactNode => {
  const start = formatPlantDateTime(detail.plannedStartAt);
  const end = formatPlantDateTime(detail.plannedEndAt);
  /* 둘 다 없으면 「— ~ —」 대신 빈 값 하나. */
  if (start === null && end === null) return t.values.blank;
  return <span>{`${start ?? t.values.blank} ~ ${end ?? t.values.blank}`}</span>;
};

/** 보류 · 스크랩 · 재작업은 0 이 아닐 때만 칸을 둔다(W/O 진행현황 상세와 같다). */
const extraQtyCell = (key: string, label: string, value: number | undefined): DetailHeadCell[] =>
  value === undefined || value === 0 ? [] : [{ key, label, value: quantity(value) }];

/** 서버가 값을 싣지 않으면 0 으로 단정하지 않는다 — 「미확정」. */
const quantityOrUnknown = (value: number | undefined): string =>
  value === undefined ? t.values.notConfirmed : quantity(value);

/*
 * 서버의 차이는 「지시 − 양품」이라 미달이 양수, 초과가 음수다. 부호를 그대로 보이면 음수를 수량으로 읽는다 — 미달 · 초과를
 * 이름으로 가르고 값은 크기만 보인다. 0 이면 칸을 두지 않는다(판정 칸이 「정상」을 말한다).
 */
const varianceCell = (varianceQty: number | undefined): DetailHeadCell[] => {
  if (varianceQty === undefined || varianceQty === 0) return [];
  return [
    {
      key: 'varianceQty',
      label: varianceQty > 0 ? t.fields.shortfallQty : t.fields.overageQty,
      value: <span className="work-order-close-variance">{quantity(Math.abs(varianceQty))}</span>,
    },
  ];
};

const progressCells = (detail: WorkOrderCloseDetailFact): DetailHeadCell[] => {
  const progress = detail.progress;
  if (progress === null) {
    return [{ key: 'progress', label: t.fields.progress, value: t.values.notConfirmed }];
  }

  return [
    {
      key: 'judgment',
      label: t.fields.judgment,
      value: (
        <Chip variant="status" status={JUDGMENT_STATUS[progress.completionJudgmentCode]} size="sm">
          {t.judgments[progress.completionJudgmentCode]}
        </Chip>
      ),
    },
    { key: 'goodQty', label: t.fields.goodQty, value: quantity(progress.goodQty) },
    { key: 'defectQty', label: t.fields.defectQty, value: quantityOrUnknown(progress.defectQty) },
    ...extraQtyCell('holdQty', t.fields.holdQty, progress.holdQty),
    ...extraQtyCell('scrapQty', t.fields.scrapQty, progress.scrapQty),
    ...extraQtyCell('reworkQty', t.fields.reworkQty, progress.reworkQty),
    ...varianceCell(progress.varianceQty),
    {
      key: 'achievementRate',
      label: t.fields.achievementRate,
      value: formatAchievementRate(progress.achievementRate),
    },
  ];
};

/**
 * 작업지시 마감 상세의 머리 격자 표(사용자 결정 2026-12-08 안 A) — 이름표 | 값 짝. W/O 진행현황 상세와 같은
 * `patterns/detail-head` 이고, 첫 칸이 W/O 번호다(제목 줄 없음).
 *
 * 예전의 큰 숫자 카드 11개(실적 8 · 선발행 LOT 3)를 칸으로 줄였다. 단위는 지시 수량 칸에만 붙이고, 판정은 칩 하나로 둔다.
 * 선발행 LOT 은 마감과 함께 폐번될 것(실적 없음)만, 0 이 아닐 때 칸을 둔다.
 */
export const WorkOrderCloseDetailSummaryPane = ({
  state,
  statusLabel = (statusCode) => statusCode,
  lineLabel,
  itemLabel = null,
}: WorkOrderCloseDetailSummaryPaneProps): JSX.Element => {
  if (state.kind === 'CHECKING') {
    return (
      <div aria-label={t.loading} role="status">
        <SkeletonText lines={4} />
      </div>
    );
  }

  if (state.kind === 'UNAVAILABLE') return <>{state.content}</>;

  const { detail, unitLabel } = state;
  const unit =
    unitLabel === null || unitLabel.trim() === '' ? t.values.unitNotConfirmed : unitLabel;
  const fallbackItem = splitCodeName(itemLabel ?? '', t.values.blank);
  const voided = detail.preIssuedLots?.withoutResultCount ?? 0;
  const cells: DetailHeadCell[] = [
    /* 번호는 줄 하나를 다 쓴다 — 좁은 상세 칸(두 짝)에서 번호가 두 줄로 접히지 않게(한 줄 칸 규칙). */
    { key: 'workOrderNo', label: t.fields.workOrderNo, value: detail.workOrderNo, size: 'wide' },
    { key: 'statusCode', label: t.fields.statusCode, value: statusLabel(detail.statusCode) },
    {
      key: 'orderQty',
      label: t.fields.orderQty,
      value: `${quantity(detail.orderQty)} ${unit}`,
    },
    {
      key: 'itemCode',
      label: t.fields.itemCode,
      value: blankOr(detail.itemCode ?? fallbackItem.code),
      code: true,
    },
    {
      key: 'productionOrder',
      label: t.fields.productionOrder,
      value: blankOr(detail.productionOrderNo),
    },
    {
      key: 'itemName',
      label: t.fields.itemName,
      value: blankOr(detail.itemName ?? fallbackItem.name),
      size: 'wide',
    },
    {
      key: 'productionLine',
      label: t.fields.productionLine,
      value:
        detail.productionLineId === null || lineLabel === undefined
          ? t.values.blank
          : lineLabel(detail.productionLineId),
    },
    {
      key: 'plannedPeriod',
      label: t.fields.plannedPeriod,
      value: plannedPeriod(detail),
      size: 'wide',
    },
    ...progressCells(detail),
    ...(voided === 0
      ? []
      : [
          {
            key: 'voidedLots',
            label: t.fields.voidedLots,
            value: `${String(voided)}${t.units.count}`,
          },
        ]),
  ];

  return <DetailHead label={t.pane} className="work-order-close-head" cells={cells} />;
};
