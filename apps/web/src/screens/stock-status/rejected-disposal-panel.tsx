import { Button, EmptyState, SkeletonText, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { PageNav } from '../../patterns/page-nav';
import { runRequest } from '../../patterns/request';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { ErpListTable } from '../erp-item/erp-data-parts';
import { ISSUE_TYPE_OTHER, SOURCE_DOCUMENT_TYPE_CODE } from '../product-disposal-request/codes';
import { IssuePanel } from '../product-disposal-request/issue-panel';
import { ISSUE_STATUS_REGISTERED, issueStateOf } from '../product-disposal-request/issue-state';
import { useUomLookup } from '../product-disposal-request/lookups';
import {
  disposalRequestKeys,
  useApprovalStatuses,
  useDecisionsRequested,
  useIssueLines,
} from '../product-disposal-request/queries';
import { DisposalRequestDialog } from '../product-disposal-request/request-dialog';
import { toIssueRow, type IssueRow } from '../product-disposal-request/types';
import { PickEmpty } from './detail-block';

const t = messages.stockStatus.rejected.disposal;

/** 출고 전(등록) 폐기 전표를 한 번에 넉넉히 읽는다 — 반려 여부는 전표마다 결재를 읽어야 알 수 있어 화면이 거른다(서버 상한 200). */
const SCAN_SIZE = 200;

/** 처분 판정에서 온 출고 전 폐기 전표 — 「폐기 처리 이력」과 같은 질의에 출고 전 조건만 더한다. */
const useRegisteredDisposals = (page: number, itemTypeCodes: readonly string[]) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: [...disposalRequestKeys.all, 'rejected-scan', page, itemTypeCodes] as const,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/logistics/goods-issues', {
          params: {
            query: {
              issueTypeCode: ISSUE_TYPE_OTHER,
              sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE_CODE,
              itemTypeCode: [...itemTypeCodes],
              statusCode: ISSUE_STATUS_REGISTERED,
              page,
              size: SCAN_SIZE,
            },
          },
        }),
      );
      return { items: data.items.map(toIssueRow), page: data.page };
    },
  });
};

/**
 * [반려 건 재상신] 창의 「폐기」 탭(omf-all-around#400) — 메뉴 범위의 출고 전 폐기 전표 중 결재가 반려이고, 그 판정으로 아직
 * 다시 요청하지 않은 것만 모은다(「폐기 전표 관리」 탭의 체크 조건과 같다).
 *
 * 폐기는 반려 전표를 그대로 다시 올리지 않고 **그 판정으로 새 폐기 요청**을 낸다 — 현황 관리 [폐기 요청]과 같은 창
 * (`DisposalRequestDialog`)을 그 판정 · LOT 으로 연다. 전표를 고르면 결재 진행 · 반려 의견(`IssuePanel`)이 아래에 선다.
 */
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
  const approvals = useApprovalStatuses(
    items.map((row) => row.approvalRequestId).filter((id): id is number => id !== null),
  );
  const approvalOf = (row: IssueRow) =>
    row.approvalRequestId === null ? null : approvals.statusOf(row.approvalRequestId);
  const rejectedRows = items.filter((row) => issueStateOf(row, approvalOf(row)) === 'rejected');
  const decisions = useDecisionsRequested(rejectedRows.map((row) => row.sourceDocumentId));
  /* 같은 판정이 여러 번 반려됐으면 마지막 전표 하나만 — 다시 요청은 판정 단위라 한 줄이면 된다. */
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
  const isReading =
    items.some((row) => issueStateOf(row, approvalOf(row)) === 'loading') ||
    rejectedRows.some((row) => decisions.requestedOf(row.sourceDocumentId) === null);
  const lines = useIssueLines(rows.map((row) => row.goodsIssueId));
  const uoms = useUomLookup();

  const joined = (
    row: IssueRow,
    pick: (line: { lotNo: string; issueQty: number; uomId: number }) => string,
  ) => {
    const found = lines.linesOf(row.goodsIssueId);
    if (found === null) return lines.isError ? messages.common.reference.unknown : '…';
    return [...new Set(found.map(pick))].join(', ');
  };

  const columns: Column<IssueRow>[] = [
    { key: 'goodsIssueNo', header: t.no, width: '170px', align: 'center' },
    {
      key: 'lot',
      header: t.lot,
      width: '200px',
      render: (row) => joined(row, (line) => line.lotNo),
    },
    {
      key: 'qty',
      header: t.qty,
      width: '110px',
      align: 'center',
      render: (row) =>
        joined(
          row,
          (line) => `${String(line.issueQty)} ${lookupDisplayLabel(uoms, String(line.uomId))}`,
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
      <ErpListTable
        label={t.listLabel}
        storageKey="omf-mes:stock-status:columns:rejected-disposal:v1"
        className="erp-data-list-static"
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
          lotId={lines.linesOf(requesting.goodsIssueId)?.[0]?.lotId ?? null}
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
