import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DetailHead, type DetailHeadCell } from '../detail-head';
import { lotStatusTone } from './cells';
import type { TraceLot } from './types';

const t = messages.traceTree;

export type SummaryFact = DetailHeadCell;

export interface TraceSummaryCardProps {
  lot: TraceLot;
  /** LOT 종류 이름(「자재 관리 LOT」·「제품 LOT」 등). */
  kindLabel: string;
  statusName: string;
  /** 시리얼로 들어온 줄이면 그 시리얼. */
  serialNo: string | null;
  /** 그 LOT 의 사실 — 품목 · 입하 · 공급사 · IQC(정방향) 또는 품목 · 출하(역방향). 한 칸에 값 하나. */
  facts: readonly SummaryFact[];
  /** 계보의 건수. */
  counts: readonly SummaryFact[];
}

/**
 * 고른 LOT 요약(오른쪽 맨 위) — 입고 관리 상세와 같은 이름표 | 값 격자 표(`DetailHead`, 사용자 지시 2026-12-08).
 * 조회 기준 LOT 번호 · 종류 · 상태 · (시리얼), 그 LOT 의 사실, 계보의 건수를 한 표에 둔다. 「일부만 보입니다」는 위 알림이 맡는다.
 */
export const TraceSummaryCard = ({
  lot,
  kindLabel,
  statusName,
  serialNo,
  facts,
  counts,
}: TraceSummaryCardProps) => (
  <DetailHead
    label={t.summary.label}
    className="trace-tree-summary"
    cells={[
      { key: 'lotNo', label: t.summary.lotNo, value: lot.lotNo, size: 'wide' },
      { key: 'kind', label: t.summary.lotKind, value: kindLabel },
      {
        key: 'status',
        label: t.summary.status,
        value: (
          <Chip variant="status" size="sm" status={lotStatusTone(lot.statusCode)}>
            {statusName}
          </Chip>
        ),
      },
      ...(serialNo === null ? [] : [{ key: 'serial', label: t.summary.serial, value: serialNo }]),
      ...facts,
      ...counts,
    ]}
  />
);
