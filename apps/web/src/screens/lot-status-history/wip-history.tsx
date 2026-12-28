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
const WIP_HISTORY_PAGE_SIZE: LotPageSize = 100;

type HistoryLine = WipHistoryRow & { rowKey: string };

const QTY_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

export const signedQtyText = (qty: number): string =>
  qty > 0 ? `+${QTY_FORMAT.format(qty)}` : qty < 0 ? `−${QTY_FORMAT.format(-qty)}` : '0';

const KIND_TONE = {
  RESULT: 'success',
  INPUT: 'info',
  CHAIN: 'idle',
  ADJUST: 'warning',
} as const;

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
      align: 'center',
      render: (row) => <b>{withUom(signedQtyText(row.qty), uomCode)}</b>,
    },
    {
      key: 'workOrderNo',
      header: h.columns.workOrder,
      align: 'center',
      render: (row) => row.workOrderNo ?? EMPTY,
    },
    {
      key: 'actorName',
      header: h.columns.actor,
      align: 'center',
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
