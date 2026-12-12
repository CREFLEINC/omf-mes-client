import { AlertBanner, Button, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { InfoTip } from '../../patterns/info-tip';
import { ListTable } from '../../patterns/list-table';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { PageNav } from '../../patterns/page-nav';
import { type StatusWord, type StatusWords, statusWord } from '../../patterns/status-words';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { APPROVAL_TONE } from '../product-disposal-request/history-pane';
import {
  approvalLabelOf,
  IssuePanel,
  PickIssueEmpty,
} from '../product-disposal-request/issue-panel';
import { ISSUE_STATUS_POSTED, issueStateOf } from '../product-disposal-request/issue-state';
import { useUomLookup } from '../product-disposal-request/lookups';
import {
  useApprovalStatuses,
  useIssueLines,
  useLotIssues,
  useScrapDecisionLots,
  type GoodsIssueLine,
} from '../product-disposal-request/queries';
import { formatDateTime, type IssueRow } from '../product-disposal-request/types';

const t = messages.productDisposalRequest;

export const DISPOSAL_APPROVAL_WORDS = {
  posted: 'Approved',
  approved: 'Approved',
  waiting: 'Pending',
  rejected: 'Rejected',
  notSubmitted: 'Open',
} as const satisfies StatusWords;

export const DISPOSAL_ISSUE_WORDS: Record<'posted' | 'notPosted', StatusWord> = {
  posted: 'Posted',
  notPosted: 'Open',
};

const TAB_PAGE_SIZE = 50;

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export type DisposalTabTarget =
  | { kind: 'lot'; lotId: number }
  | { kind: 'row'; warehouseId: number; itemId: number; isLocationView: boolean };

export interface DisposalTabProps {
  target: DisposalTabTarget;
  scope: StockScope;
  locationNameOf: (locationId: number) => string;
  onChanged: () => void;
}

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
  const [selectedId, setSelectedId] = useState<number | null>(null);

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

  useEffect(() => {
    if (issues.isPending || selectedId === null) return;
    if (!issues.rows.some((row) => row.goodsIssueId === selectedId)) setSelectedId(null);
  }, [issues.isPending, issues.rows, selectedId]);

  const lotSet = new Set(lotIds);
  const ownLines = (row: IssueRow): GoodsIssueLine[] | null =>
    lines.linesOf(row.goodsIssueId)?.filter((line) => lotSet.has(line.lotId)) ?? null;
  const joined = (row: IssueRow, pick: (line: GoodsIssueLine) => string): string => {
    const found = ownLines(row);
    if (found === null) return lines.isError ? messages.common.reference.unknown : '…';
    return [...new Set(found.map(pick))].join(', ');
  };

  const columns: Column<IssueRow>[] = [
    {
      key: 'no',
      header: t.tab.fields.no,
      width: '170px',
      render: (row) => row.goodsIssueNo,
    },
    ...(target.kind === 'row'
      ? [
          {
            key: 'lot',
            header: t.tab.fields.lot,
            width: '160px',
            render: (row: IssueRow) => oneLine(joined(row, (line) => line.lotNo)),
          },
        ]
      : []),
    ...(target.kind === 'row' && target.isLocationView
      ? [
          {
            key: 'location',
            header: t.tab.fields.location,
            width: '140px',
            render: (row: IssueRow) =>
              oneLine(joined(row, (line) => locationNameOf(line.sourceLocationId))),
          },
        ]
      : []),
    {
      key: 'qty',
      header: t.tab.fields.qty,
      width: '96px',
      align: 'end',
      render: (row) =>
        oneLine(
          joined(
            row,
            (line) => `${String(line.issueQty)} ${lookupDisplayLabel(uoms, String(line.uomId))}`,
          ),
        ),
    },
    {
      key: 'approval',
      header: t.tab.fields.approval,
      width: '96px',
      align: 'center',
      render: (row) => {
        const state = issueStateOf(
          row,
          row.approvalRequestId === null ? null : approvals.statusOf(row.approvalRequestId),
        );
        return (
          <Chip size="sm" status={APPROVAL_TONE[state]}>
            {statusWord(DISPOSAL_APPROVAL_WORDS, state, approvalLabelOf(state))}
          </Chip>
        );
      },
    },
    {
      key: 'issue',
      header: t.tab.fields.issue,
      width: '96px',
      align: 'center',
      render: (row) =>
        DISPOSAL_ISSUE_WORDS[row.statusCode === ISSUE_STATUS_POSTED ? 'posted' : 'notPosted'],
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
  const selected = visible.find((row) => row.goodsIssueId === selectedId) ?? null;
  const storageKey = `omf-mes:stock-status:columns:disposal:${target.kind === 'lot' ? 'lot' : target.isLocationView ? 'location' : 'item'}`;

  return (
    <div className="stock-status-disposal-tab">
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
          <section className="stock-status-detail-block" aria-label={t.search.listTitle}>
            {target.kind === 'row' && target.isLocationView && (
              <div className="stock-status-detail-head disposal-tab-list-head">
                <InfoTip text={t.tab.locationNotice} />
              </div>
            )}
            <ListTable
              label={messages.stockStatus.detailTabs.disposal}
              storageKey={storageKey}
              fitContent
              columns={columns}
              rows={visible}
              getRowId={(row) => String(row.goodsIssueId)}
              pick={{
                currentId: selectedId === null ? null : String(selectedId),
                onPick: (row) => {
                  setSelectedId(row.goodsIssueId);
                },
                onUnpick: () => {
                  setSelectedId(null);
                },
              }}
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
                setSelectedId(null);
              }}
              empty={<EmptyState size="sm" live title={t.tab.empty} />}
            />
            {total > TAB_PAGE_SIZE && (
              <PageNav
                meta={{ page: current, size: TAB_PAGE_SIZE, total }}
                onChangePage={(next) => {
                  setPage(next);
                  setSelectedId(null);
                }}
              />
            )}
          </section>
          {total > 0 && (
            <section className="stock-status-detail-block is-divided" aria-label={t.approval.title}>
              {selected === null ? (
                <PickIssueEmpty />
              ) : (
                <IssuePanel
                  key={selected.goodsIssueId}
                  issue={selected}
                  onChanged={onChanged}
                  canPost={false}
                  canResubmit={false}
                />
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
};
