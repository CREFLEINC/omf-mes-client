import { AlertBanner, Button, type Column, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { PageNav } from '../../patterns/page-nav';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { approvalLabelOf, issueLabelOf } from '../product-disposal-request/issue-panel';
import { IssueSelectionPanel } from '../product-disposal-request/issue-selection-panel';
import { issueStateOf } from '../product-disposal-request/issue-state';
import { IssueTable } from '../product-disposal-request/issue-table';
import { DisposalRequestDialog } from '../product-disposal-request/request-dialog';
import { useUomLookup } from '../product-disposal-request/lookups';
import {
  useApprovalStatuses,
  useDisposalTargets,
  useIssueLines,
  useLotIssues,
  useScrapDecisionLots,
  type GoodsIssueLine,
} from '../product-disposal-request/queries';
import { formatDateTime, type IssueRow } from '../product-disposal-request/types';

const t = messages.productDisposalRequest;

/** 「폐기」 탭 이력 한 쪽 — 팝업 처리 이력과 같은 50건(명세 7장). */
const TAB_PAGE_SIZE = 50;

/**
 * 「폐기」 탭이 전표를 찾는 기준(명세 4장).
 * - LOT별: 고른 LOT 이 줄에 담긴 전표.
 * - 품목별 · 위치별: 그 창고 · 품목의 폐기 판정(처리 상태 무관)이 가리키는 LOT 마다의 전표. 판정 목록에 위치 조건이 없어
 *   위치별도 창고 · 품목 기준이다.
 */
export type DisposalTabTarget =
  | { kind: 'lot'; lotId: number }
  | { kind: 'row'; warehouseId: number; itemId: number; isLocationView: boolean };

export interface DisposalTabProps {
  target: DisposalTabTarget;
  scope: StockScope;
  /** 위치 이름 — 위치별 「위치」 칸. */
  locationNameOf: (locationId: number) => string;
  /** 출고 · 상신 뒤 — 잔액 목록 · 상세 박스를 다시 부른다. */
  onChanged: () => void;
}

/**
 * 현황 관리 상세 박스의 「폐기」 탭(omf-all-around#395) — 그 줄의 폐기 전표(반려 · 출고 완료 포함)와 고른 전표의 결재 진행 ·
 * [기타출고 처리] · [다시 상신]. 같은 전표가 여러 LOT 에 걸치면 한 줄로 합치고, 출고일 최신 순으로 50건씩 보인다.
 */
export const DisposalTab = ({ target, scope, locationNameOf, onChanged }: DisposalTabProps) => {
  const itemTypeCodes = STOCK_SCOPE_ITEM_TYPES[scope];
  const decisionLots = useScrapDecisionLots(
    target.kind === 'row' ? { warehouseId: target.warehouseId, itemId: target.itemId } : null,
    itemTypeCodes,
  );
  const lotIds = useMemo(
    () => (target.kind === 'lot' ? [target.lotId] : (decisionLots.data ?? [])),
    [target, decisionLots.data],
  );
  const issues = useLotIssues(lotIds, itemTypeCodes);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  /* 반려 전표의 [폐기 요청] — [일괄 폐기] 팝업과 같은 요청 창(처리 대기 판정에서 고른다 · 사용자 지시). 요청할 판정이 없으면 세우지 않는다. */
  const [isRequesting, setIsRequesting] = useState(false);
  const targets = useDisposalTargets(1, itemTypeCodes, null, true);
  const canRequest = targets.isError || (targets.data?.items.length ?? 0) > 0;

  const total = issues.rows.length;
  const lastPage = Math.max(1, Math.ceil(total / TAB_PAGE_SIZE));
  const current = Math.min(page, lastPage);
  const visible = issues.rows.slice((current - 1) * TAB_PAGE_SIZE, current * TAB_PAGE_SIZE);

  const approvals = useApprovalStatuses(
    visible.map((row) => row.approvalRequestId).filter((id): id is number => id !== null),
  );
  const lines = useIssueLines(visible.map((row) => row.goodsIssueId));
  const uoms = useUomLookup();

  /* 다시 읽은 목록에 고른 전표가 없으면 고름을 푼다. */
  useEffect(() => {
    if (issues.isPending) return;
    setSelectedIds((ids) => {
      const kept = ids.filter((id) => issues.rows.some((row) => row.goodsIssueId === id));
      return kept.length === ids.length ? ids : kept;
    });
  }, [issues.isPending, issues.rows]);

  const lotSet = new Set(lotIds);
  /* 이 줄의 LOT 이 담긴 전표 줄만 — 전표에 다른 LOT 이 함께 있어도 이 칸에는 이 줄의 것만 적는다(출고 확인 창이 전부를 보인다). */
  const ownLines = (row: IssueRow): GoodsIssueLine[] | null =>
    lines.linesOf(row.goodsIssueId)?.filter((line) => lotSet.has(line.lotId)) ?? null;
  const joined = (row: IssueRow, pick: (line: GoodsIssueLine) => string): string => {
    const found = ownLines(row);
    if (found === null) return lines.isError ? messages.common.reference.unknown : '…';
    return [...new Set(found.map(pick))].join(', ');
  };

  const columns: Column<IssueRow>[] = [
    { key: 'no', header: t.tab.fields.no, width: '170px', render: (row) => row.goodsIssueNo },
    ...(target.kind === 'row'
      ? [
          {
            key: 'lot',
            header: t.tab.fields.lot,
            width: '160px',
            render: (row: IssueRow) => joined(row, (line) => line.lotNo),
          },
        ]
      : []),
    ...(target.kind === 'row' && target.isLocationView
      ? [
          {
            key: 'location',
            header: t.tab.fields.location,
            width: '140px',
            render: (row: IssueRow) => joined(row, (line) => locationNameOf(line.sourceLocationId)),
          },
        ]
      : []),
    {
      key: 'qty',
      header: t.tab.fields.qty,
      width: '96px',
      render: (row) =>
        joined(
          row,
          (line) => `${String(line.issueQty)} ${lookupDisplayLabel(uoms, String(line.uomId))}`,
        ),
    },
    {
      key: 'approval',
      header: t.tab.fields.approval,
      width: '96px',
      render: (row) =>
        approvalLabelOf(
          issueStateOf(
            row,
            row.approvalRequestId === null ? null : approvals.statusOf(row.approvalRequestId),
          ),
        ),
    },
    { key: 'issue', header: t.tab.fields.issue, width: '96px', render: issueLabelOf },
    {
      key: 'issuedAt',
      header: t.tab.fields.issuedAt,
      render: (row) => formatDateTime(row.issuedAt),
    },
  ];

  const isLoading = (target.kind === 'row' && decisionLots.isPending) || issues.isPending;
  const isError = decisionLots.isError || issues.isError;
  const selected = issues.rows.filter((row) => selectedIds.includes(row.goodsIssueId));
  const approvalOf = (row: IssueRow) =>
    row.approvalRequestId === null ? null : approvals.statusOf(row.approvalRequestId);

  return (
    <div className="stock-status-disposal-tab">
      {target.kind === 'row' && target.isLocationView && (
        <p className="iqc-inspection-action-note" data-tone="info" role="note">
          <Icon name="info" size={16} aria-hidden />
          {t.tab.locationNotice}
        </p>
      )}
      {isError ? (
        <AlertBanner
          variant="error"
          action={
            <Button
              variant="outlined"
              size="sm"
              onClick={() => {
                void decisionLots.refetch();
                issues.refetch();
              }}
            >
              {messages.common.retry}
            </Button>
          }
        >
          {t.tab.loadFailed}
        </AlertBanner>
      ) : isLoading ? (
        <div role="status" aria-label={t.tab.loading}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <>
          <IssueTable
            storageKey={`omf-mes:stock-status:columns:disposal:${target.kind === 'lot' ? 'lot' : target.isLocationView ? 'location' : 'item'}`}
            label={messages.stockStatus.detailTabs.disposal}
            columns={columns}
            rows={visible}
            selectedIds={selectedIds}
            onSelect={setSelectedIds}
            emptyTitle={t.tab.empty}
          />
          {total > TAB_PAGE_SIZE && (
            <PageNav
              meta={{ page: current, size: TAB_PAGE_SIZE, total }}
              onChangePage={(next) => {
                setPage(next);
                setSelectedIds([]);
              }}
            />
          )}
          {total > 0 && (
            <IssueSelectionPanel
              issues={selected}
              approvalOf={approvalOf}
              onChanged={onChanged}
              {...(canRequest ? { onRequest: () => setIsRequesting(true) } : {})}
            />
          )}
        </>
      )}
      {isRequesting && (
        <DisposalRequestDialog
          open
          itemTypeCodes={itemTypeCodes}
          onClose={() => setIsRequesting(false)}
          onChanged={() => {
            issues.refetch();
            onChanged();
          }}
          onDone={() => {
            setIsRequesting(false);
            void targets.refetch();
            issues.refetch();
            onChanged();
          }}
        />
      )}
    </div>
  );
};
