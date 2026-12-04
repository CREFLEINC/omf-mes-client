import {
  AlertBanner,
  Button,
  Chip,
  type Column,
  EmptyState,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type JSX } from 'react';

import { PageNav } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { LOT_PAGE_SIZES, type LotPageSize } from './filters';
import { codeName, useWipAdjustReasonOptions } from './options';
import { useWipHistory, type WipHistoryRow } from './queries';
import { withUom } from './uoms';

const t = messages.lotStatusHistory;
const h = t.detail.wipHistory;
const EMPTY = '—';
/** 계약 기본 쪽 크기(50) — 이 화면이 고르는 쪽 크기(10 · 20 · 50) 중 가장 큰 것. */
const WIP_HISTORY_PAGE_SIZE: LotPageSize = 50;

/** 같은 시각 · 같은 양의 줄이 둘일 수 있어 줄 열쇠는 받은 차례로 단다. */
type HistoryLine = WipHistoryRow & { rowKey: string };

const QTY_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

/** 남은 수량에 준 영향 — 늘면 「+n」, 줄면 「−n」(서버 부호 그대로). */
export const signedQtyText = (qty: number): string =>
  qty > 0 ? `+${QTY_FORMAT.format(qty)}` : qty < 0 ? `−${QTY_FORMAT.format(-qty)}` : '0';

const KIND_TONE = {
  RESULT: 'success',
  INPUT: 'info',
  CHAIN: 'idle',
  ADJUST: 'warning',
} as const;

/**
 * 「수량 이력」 탭(피처 018 FR-019 · 계약 §9 · 시안 ③) — 반제품 LOT 에만. 실적 배분 · 투입(길) · 옛 자동 연결 · 조정을 최신이
 * 위로. 칸: 시각 · 구분 · 길과 사유 · 수량(+/−) · W/O · 작업자와 처리자 · 메모. 관리자 확인 투입의 사유는 메모 칸에 온다.
 */
export const WipHistory = ({
  lotId,
  uomCode,
}: {
  lotId: number;
  uomCode: string | null;
}): JSX.Element => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<LotPageSize>(WIP_HISTORY_PAGE_SIZE);
  const history = useWipHistory(lotId, page, pageSize);
  const reasons = useWipAdjustReasonOptions();

  const pathText = (row: WipHistoryRow): string => {
    if (row.kind === 'INPUT')
      return row.inputPathCode === null ? EMPTY : h.paths[row.inputPathCode];
    if (row.kind === 'ADJUST')
      return row.reasonCode === null ? EMPTY : codeName(reasons.data?.items, row.reasonCode);
    return EMPTY;
  };

  const columns: Column<HistoryLine>[] = [
    {
      key: 'at',
      header: h.columns.at,
      align: 'center',
      render: (row) => formatPlantDateTime(row.at) ?? row.at,
    },
    {
      key: 'kind',
      header: h.columns.kind,
      align: 'center',
      render: (row) => (
        <Chip variant="status" size="sm" status={KIND_TONE[row.kind]}>
          {h.kinds[row.kind]}
        </Chip>
      ),
    },
    { key: 'path', header: h.columns.path, render: pathText },
    {
      key: 'qty',
      header: h.columns.qty,
      align: 'end',
      render: (row) => <b>{withUom(signedQtyText(row.qty), uomCode)}</b>,
    },
    {
      key: 'workOrderNo',
      header: h.columns.workOrder,
      render: (row) => row.workOrderNo ?? EMPTY,
    },
    {
      key: 'actorName',
      header: h.columns.actor,
      render: (row) => row.actorName ?? (row.kind === 'CHAIN' ? h.chainActor : EMPTY),
    },
    { key: 'memo', header: h.columns.memo, render: (row) => row.memo ?? EMPTY },
  ];

  return (
    <section aria-label={h.tab}>
      {history.isPending && (
        <div role="status" aria-label={h.loading}>
          <SkeletonText lines={3} />
        </div>
      )}
      {history.isError && (
        <AlertBanner
          className="lot-detail-failure-banner"
          variant="error"
          title={h.failed}
          action={
            <Button
              variant="outlined"
              size="sm"
              aria-label={t.detail.retryLabel(h.tab)}
              onClick={() => void history.refetch()}
            >
              {t.detail.retry}
            </Button>
          }
        />
      )}
      {history.data !== undefined && (
        <>
          <div
            className="wide-table lot-status-table lot-detail-table"
            aria-busy={history.isFetching}
          >
            <Table
              density="comfortable"
              caption={h.tab}
              columns={columns}
              rows={history.data.items.map((row, index) => ({
                ...row,
                rowKey: `${String(page)}:${String(index)}`,
              }))}
              getRowId={(row) => row.rowKey}
              empty={<EmptyState size="sm" title={h.empty} />}
            />
          </div>
          {history.data.page.total > history.data.items.length && (
            <PageNav
              sizes={LOT_PAGE_SIZES}
              controlSize="sm"
              buttonSize="md"
              meta={{
                page: history.data.page.page > 0 ? history.data.page.page : page,
                size: history.data.page.size > 0 ? history.data.page.size : pageSize,
                total: history.data.page.total,
              }}
              onChangePage={setPage}
              onChangeSize={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          )}
        </>
      )}
    </section>
  );
};
