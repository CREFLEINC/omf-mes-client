import { AlertBanner, Button, SkeletonText } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

import { DetailHead } from '../../patterns/detail-head';
import { formatPlantDateTime } from '../../patterns/plant-time';
import type { WorkOrderCloseDetailFact } from './queries';

type WorkOrder = components['schemas']['WorkOrder'];

const t = messages.workOrderClose.closeResult;

export type WorkOrderCloseResultState =
  | { kind: 'CHECKING' }
  | { kind: 'UNAVAILABLE'; onRetry: () => void }
  | { kind: 'RESOLVED'; detail: WorkOrderCloseDetailFact; reasonLabel: (code: string) => string };

/**
 * 마감자 · 사번 · 마감 경로를 한 칸에 하나씩. POP 작업자 → 관리웹 계정 순서이고, 둘 다 없으면
 * (이 기능 전 마감) 지어내지 않는다.
 */
const closerFields = (detail: WorkOrderCloseDetailFact): [string, string][] => {
  if (detail.closedWorkerName !== null) {
    return [
      [t.fields.closedBy, detail.closedWorkerName],
      [t.fields.closedByNo, detail.closedWorkerNo ?? t.values.unknown],
      [t.fields.closedVia, t.values.pop],
    ];
  }
  if (detail.closedByUserName !== null) {
    return [
      [t.fields.closedBy, detail.closedByUserName],
      [t.fields.closedByNo, t.values.none],
      [t.fields.closedVia, t.values.web],
    ];
  }

  return [
    [t.fields.closedBy, t.values.unknown],
    [t.fields.closedByNo, t.values.unknown],
    [t.fields.closedVia, t.values.unknown],
  ];
};

const dispositionLabel = (code: WorkOrder['closeDispositionCode'] | null): string =>
  code === null || code === undefined
    ? t.values.none
    : messages.workOrderClose.input.remainder[code];

export const WorkOrderCloseResultPane = ({
  state,
}: {
  state: WorkOrderCloseResultState;
}): JSX.Element => {
  if (state.kind === 'CHECKING') {
    return (
      <section aria-label={t.pane} className="pane work-order-close-summary-pane">
        <h2 className="pane-title">{t.pane}</h2>
        <div aria-label={t.loading} role="status">
          <SkeletonText lines={3} />
        </div>
      </section>
    );
  }

  if (state.kind === 'UNAVAILABLE') {
    return (
      <section aria-label={t.pane} className="pane work-order-close-summary-pane">
        <h2 className="pane-title">{t.pane}</h2>
        <AlertBanner
          variant="error"
          action={<Button onClick={state.onRetry}>{messages.common.retry}</Button>}
        >
          {t.loadFailed}
        </AlertBanner>
      </section>
    );
  }

  const { detail } = state;
  /* 마감 시점 판정 — 지금 판정은 마감 뒤 지연 실적으로 바뀔 수 있다. */
  const judgment = detail.closeJudgmentCode;
  const fields: [label: string, value: string][] = [
    [t.fields.closedAt, formatPlantDateTime(detail.closedAt) ?? t.values.unknown],
    ...closerFields(detail),
    [
      t.fields.judgment,
      judgment === null
        ? t.values.unknown
        : messages.workOrderClose.detailSummary.judgments[judgment],
    ],
    [t.fields.disposition, dispositionLabel(detail.closeDispositionCode)],
    [
      t.fields.reason,
      detail.completionVarianceReasonCode === null
        ? t.values.none
        : state.reasonLabel(detail.completionVarianceReasonCode),
    ],
    [
      t.fields.voidedLots,
      detail.voidedLotCount === null
        ? t.values.unknown
        : `${String(detail.voidedLotCount)}${messages.workOrderClose.detailSummary.units.count}`,
    ],
  ];

  return (
    <section aria-label={t.pane} className="pane work-order-close-summary-pane">
      <h2 className="pane-title">{t.pane}</h2>
      {/* 이름표 | 값 격자 표 — 마감 전 상세 머리 표 · 입고 관리 상세와 같은 생김새(사용자 지시 2026-12-10). */}
      <DetailHead
        label={t.pane}
        className="work-order-close-head"
        cells={fields.map(([label, value]) => ({ key: label, label, value }))}
      />
    </section>
  );
};
