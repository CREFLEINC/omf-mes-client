import { AlertBanner, Button, Chip, type Column, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { PageNav } from '../../patterns/page-nav';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { APPROVAL_TONE } from '../product-disposal-request/history-pane';
import {
  approvalLabelOf,
  issueLabelOf,
  type ReRequestTarget,
} from '../product-disposal-request/issue-panel';
import { IssueSelectionPanel } from '../product-disposal-request/issue-selection-panel';
import { isActionableIssue, issueStateOf } from '../product-disposal-request/issue-state';
import { IssueTable } from '../product-disposal-request/issue-table';
import { DisposalRequestDialog } from '../product-disposal-request/request-dialog';
import { LotDispositionActions } from './lot-disposition-actions';
import { useUomLookup } from '../product-disposal-request/lookups';
import {
  useApprovalStatuses,
  useDecisionsRequested,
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
  /* 반려 전표의 [폐기 요청] — 그 전표를 만든 판정 하나로 요청 창을 연다(사용자 지시). */
  const [reRequest, setReRequest] = useState<ReRequestTarget | null>(null);

  /* 출고 일시 정렬 — 이 탭은 전표를 모두 받아 화면이 쪽을 나누므로 화면에서 정렬해도 쪽을 넘겨 이어진다(사용자 지시). */
  const [issuedAtOrder, setIssuedAtOrder] = useState<'desc' | 'asc'>('desc');
  const sorted = useMemo(() => {
    const at = (row: IssueRow) => (row.issuedAt === null ? '' : row.issuedAt);
    const sign = issuedAtOrder === 'asc' ? 1 : -1;
    return [...issues.rows].sort(
      (a, b) => sign * (at(a).localeCompare(at(b)) || a.goodsIssueId - b.goodsIssueId),
    );
  }, [issues.rows, issuedAtOrder]);

  const total = sorted.length;
  const lastPage = Math.max(1, Math.ceil(total / TAB_PAGE_SIZE));
  const current = Math.min(page, lastPage);
  const visible = sorted.slice((current - 1) * TAB_PAGE_SIZE, current * TAB_PAGE_SIZE);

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
    /* LOT 번호만 왼쪽, 나머지는 가운데(사용자 지시 · omf-all-around#395). */
    {
      key: 'no',
      header: t.tab.fields.no,
      width: '170px',
      align: 'center',
      render: (row) => row.goodsIssueNo,
    },
    ...(target.kind === 'row'
      ? [
          {
            key: 'lot',
            header: t.tab.fields.lot,
            width: '160px',
            align: 'start' as const,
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
            align: 'center' as const,
            render: (row: IssueRow) => joined(row, (line) => locationNameOf(line.sourceLocationId)),
          },
        ]
      : []),
    {
      key: 'qty',
      header: t.tab.fields.qty,
      width: '96px',
      align: 'center',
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
      align: 'center',
      /* 결재 칸은 [일괄 폐기] 팝업 처리 이력과 같은 라벨(사용자 지시). */
      render: (row) => {
        const state = issueStateOf(
          row,
          row.approvalRequestId === null ? null : approvals.statusOf(row.approvalRequestId),
        );
        return (
          <Chip size="sm" status={APPROVAL_TONE[state]}>
            {approvalLabelOf(state)}
          </Chip>
        );
      },
    },
    {
      key: 'issue',
      header: t.tab.fields.issue,
      width: '96px',
      align: 'center',
      render: issueLabelOf,
    },
    {
      key: 'issuedAt',
      header: t.tab.fields.issuedAt,
      width: '160px',
      align: 'center',
      sortable: true,
      render: (row) => formatDateTime(row.issuedAt),
    },
  ];

  const isLoading = (target.kind === 'row' && decisionLots.isPending) || issues.isPending;
  const isError = decisionLots.isError || issues.isError;
  const selected = issues.rows.filter((row) => selectedIds.includes(row.goodsIssueId));
  const approvalOf = (row: IssueRow) =>
    row.approvalRequestId === null ? null : approvals.statusOf(row.approvalRequestId);
  /* 반려 전표는 그 판정을 이미 다시 요청했는지 읽어 가른다 — 다시 요청했으면 정보만 본다. */
  const rejectedDecisionIds = visible
    .filter((row) => issueStateOf(row, approvalOf(row)) === 'rejected')
    .map((row) => row.sourceDocumentId);
  const decisions = useDecisionsRequested(rejectedDecisionIds);
  const isCheckable = (row: IssueRow) =>
    isActionableIssue(issueStateOf(row, approvalOf(row)), decisions.requestedOf(row.sourceDocumentId));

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
          {/* 「재고 정보」 탭과 같은 틀 — 구획 제목 · 표 · 가는 선으로 가른 결재 진행(사용자 지시 — 디자인 통일). */}
          {/* 목록 제목은 「재고 잔액 목록 N건」과 같은 글꼴 · 건수(사용자 지시). */}
          <section className="stock-status-detail-block" aria-label={t.search.listTitle}>
            <div className="stock-status-detail-head disposal-tab-list-head">
              <h3 className="pane-title">{t.search.listTitle}</h3>
              <span className="po-board-list-count">
                {messages.common.paneList.count(total)}
              </span>
              {/* 처리 대기 폐기 판정이 있으면 [폐기 요청] — 정보 탭에서 옮겨 왔다(사용자 지시). */}
              <LotDispositionActions
                target={
                  target.kind === 'lot'
                    ? { lotId: target.lotId }
                    : { warehouseId: target.warehouseId, itemId: target.itemId }
                }
                scope={scope}
                only="disposal"
              />
            </div>
            <p className="iqc-inspection-action-note disposal-check-guide" data-tone="info" role="note">
              <Icon name="info" size={16} aria-hidden />
              {t.tab.checkGuide}
            </p>
            <div className="stock-status-row-detail-table">
              <IssueTable
                storageKey={`omf-mes:stock-status:columns:disposal:${target.kind === 'lot' ? 'lot' : target.isLocationView ? 'location' : 'item'}`}
                label={messages.stockStatus.detailTabs.disposal}
                columns={columns}
                rows={visible}
                selectedIds={selectedIds}
                isCheckable={isCheckable}
                onSelect={setSelectedIds}
                emptyTitle={t.tab.empty}
                sort={{
                  key: 'issuedAt',
                  direction: issuedAtOrder === 'asc' ? 'ascending' : 'descending',
                }}
                onSortChange={(next) => {
                  setIssuedAtOrder(
                    next === null
                      ? issuedAtOrder === 'asc'
                        ? 'desc'
                        : 'asc'
                      : next.direction === 'ascending'
                        ? 'asc'
                        : 'desc',
                  );
                  setPage(1);
                }}
              />
            </div>
            {total > TAB_PAGE_SIZE && (
              <PageNav
                meta={{ page: current, size: TAB_PAGE_SIZE, total }}
                onChangePage={(next) => {
                  setPage(next);
                  setSelectedIds([]);
                }}
              />
            )}
          </section>
          {total > 0 && (
            <section className="stock-status-detail-block is-divided" aria-label={t.approval.title}>
              <IssueSelectionPanel
                issues={selected}
                approvalOf={approvalOf}
                onChanged={onChanged}
                onRequest={setReRequest}
              />
            </section>
          )}
        </>
      )}
      {reRequest !== null && (
        <DisposalRequestDialog
          open
          itemTypeCodes={itemTypeCodes}
          decisionId={reRequest.decisionId}
          lotId={reRequest.lotId}
          onClose={() => setReRequest(null)}
          onDone={() => {
            setReRequest(null);
            decisions.refetch();
            issues.refetch();
            onChanged();
          }}
        />
      )}
    </div>
  );
};
