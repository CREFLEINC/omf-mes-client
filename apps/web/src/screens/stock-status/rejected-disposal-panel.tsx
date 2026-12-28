import { Button, EmptyState, SkeletonText, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { PageNav } from '../../patterns/page-nav';
import { runRequest } from '../../patterns/request';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { ISSUE_TYPE_OTHER, SOURCE_DOCUMENT_TYPE_CODE } from '../product-disposal-request/codes';
import { IssuePanel } from '../product-disposal-request/issue-panel';
import {
  approvalStatusOf,
  ISSUE_STATUS_REGISTERED,
  issueStateOf,
} from '../product-disposal-request/issue-state';
import { useUomLookup } from '../product-disposal-request/lookups';
import {
  disposalRequestKeys,
  useDecisionsRequested,
  APPROVAL_STALE_TIME,
  type GoodsIssueLine,
} from '../product-disposal-request/queries';
import { DisposalRequestDialog } from '../product-disposal-request/request-dialog';
import { lineQtysOf, toIssueRow, type IssueRow } from '../product-disposal-request/types';
import { PickEmpty } from './detail-block';

const t = messages.stockStatus.rejected.disposal;

const SCAN_SIZE = 200;

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

const useRegisteredDisposals = (page: number, itemTypeCodes: readonly string[]) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...disposalRequestKeys.all, 'rejected-scan', page, itemTypeCodes] as const,
    staleTime: APPROVAL_STALE_TIME,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/logistics/goods-issues', {
          params: {
            query: {
              issueTypeCode: ISSUE_TYPE_OTHER,
              sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE_CODE,
              itemTypeCode: [...itemTypeCodes],
              statusCode: ISSUE_STATUS_REGISTERED,
              withLines: true,
              page,
              size: SCAN_SIZE,
            },
          },
          signal,
        }),
      );
      return { items: data.items.map(toIssueRow), page: data.page };
    },
  });
};

export const RejectedDisposalPanel = ({
  scope,
  onChanged,
}: {
  scope: StockScope;
  onChanged: () => void;
}) => {
  const itemTypeCodes = STOCK_SCOPE_ITEM_TYPES[scope];
  const [page, setPage] = useState(1);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [requesting, setRequesting] = useState<IssueRow | null>(null);
  const list = useRegisteredDisposals(page, itemTypeCodes);
  const items = list.data?.items ?? [];
  const rejectedRows = items.filter(
    (row) => issueStateOf(row, approvalStatusOf(row)) === 'rejected',
  );
  const decisions = useDecisionsRequested(rejectedRows.map((row) => row.sourceDocumentId));
  const latestOf = new Map<number, number>();
  for (const row of rejectedRows) {
    latestOf.set(
      row.sourceDocumentId,
      Math.max(latestOf.get(row.sourceDocumentId) ?? 0, row.goodsIssueId),
    );
  }
  const rows = rejectedRows.filter(
    (row) =>
      latestOf.get(row.sourceDocumentId) === row.goodsIssueId &&
      decisions.requestedOf(row.sourceDocumentId) === false,
  );
  const isReading = rejectedRows.some(
    (row) => decisions.requestedOf(row.sourceDocumentId) === null,
  );
  const uoms = useUomLookup();

  const joined = (row: IssueRow, pick: (line: GoodsIssueLine) => string): string =>
    [...new Set(row.lines.map(pick))].join(', ');

  const columns: Column<IssueRow>[] = [
    { key: 'goodsIssueNo', header: t.no, width: '170px', align: 'center' },
    {
      key: 'lot',
      header: t.lot,
      width: '200px',
      align: 'center',
      render: (row) => oneLine(joined(row, (line) => line.lotNo)),
    },
    {
      key: 'qty',
      header: t.qty,
      width: '110px',
      align: 'center',
      render: (row) =>
        oneLine(
          lineQtysOf(row.lines)
            .map((sum) => `${String(sum.issueQty)} ${lookupDisplayLabel(uoms, String(sum.uomId))}`)
            .join(', '),
        ),
    },
    {
      key: 'actions',
      header: t.actions,
      width: '120px',
      align: 'center',
      render: (row) => (
        <Button size="sm" onClick={() => setRequesting(row)}>
          {t.request}
        </Button>
      ),
    },
  ];

  if (list.isError) {
    return <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.isPending || isReading) {
    return (
      <div role="status" aria-label={t.listLabel}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  const picked = rows.find((row) => row.goodsIssueId === pickedId) ?? null;

  return (
    <div className="stock-rejected-panel">
      <ListTable
        label={t.listLabel}
        storageKey="omf-mes:stock-status:columns:rejected-disposal:v1"
        scrollX={false}
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.goodsIssueId)}
        pick={{
          currentId: pickedId === null ? null : String(pickedId),
          onPick: (row) => setPickedId(row.goodsIssueId),
          onUnpick: () => setPickedId(null),
        }}
        empty={<EmptyState size="sm" title={t.empty} />}
      />
      {list.data.page.total > SCAN_SIZE && (
        <PageNav
          meta={list.data.page}
          onChangePage={(next) => {
            setPage(next);
            setPickedId(null);
          }}
        />
      )}
      {rows.length === 0 ? null : picked === null ? (
        <PickEmpty title={t.pickTitle} description={t.pick} />
      ) : (
        <section className="stock-status-detail-block is-divided">
          <IssuePanel key={picked.goodsIssueId} issue={picked} onChanged={onChanged} />
        </section>
      )}

      {requesting !== null && (
        <DisposalRequestDialog
          open
          itemTypeCodes={itemTypeCodes}
          decisionId={requesting.sourceDocumentId}
          lotId={requesting.lines[0]?.lotId ?? null}
          onClose={() => setRequesting(null)}
          onDone={() => {
            setRequesting(null);
            setPickedId(null);
            decisions.refetch();
            onChanged();
          }}
        />
      )}
    </div>
  );
};
