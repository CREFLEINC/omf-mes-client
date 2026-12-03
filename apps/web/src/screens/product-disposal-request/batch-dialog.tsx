import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { HistoryPane } from './history-pane';
import type { ReRequestTarget } from './issue-panel';
import { useIssueReasonCodes } from './lookups';
import {
  DEFAULT_HISTORY_VIEW,
  EMPTY_HISTORY_SEARCH,
  useApprovalStatuses,
  useDisposalTargets,
  useIssueHistory,
  type IssueHistorySearch,
  type IssueHistoryView,
} from './queries';
import { DisposalRequestDialog } from './request-dialog';

const t = messages.productDisposalRequest;

export interface DisposalBatchDialogProps {
  /** 메뉴 범위 — 처리 이력과 요청 대상을 이 범위의 품목유형으로 좁힌다. */
  scope: StockScope;
  onClose: () => void;
  /** 요청 · 상신 · 출고 뒤 — 현황 관리가 잔액 · 상세 박스를 다시 부른다. */
  onChanged: () => void;
}

/**
 * [일괄 폐기] 팝업(omf-all-around#395 · 명세 0장) — 없앤 「폐기 처리」 탭의 내용이다. 창고 · 품목 조건과 관계없이 메뉴 범위
 * 전체를 다룬다: 위 [폐기 요청](여러 품목 · 판정마다 전표), 처리 이력(전표 번호 · 출고 기간 검색 · 50건씩), 고른 전표의
 * 결재 진행 · [기타출고 처리] · [다시 상신]. 닫아도 현황 관리의 조건 · 고른 줄 · 탭은 그대로다.
 */
export const DisposalBatchDialog = ({ scope, onClose, onChanged }: DisposalBatchDialogProps) => {
  const itemTypeCodes = STOCK_SCOPE_ITEM_TYPES[scope];
  const [isRequesting, setIsRequesting] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState<IssueHistorySearch>(EMPTY_HISTORY_SEARCH);
  const [view, setView] = useState<IssueHistoryView>(DEFAULT_HISTORY_VIEW);
  const [selectedIssueIds, setSelectedIssueIds] = useState<number[]>([]);
  const issueReasons = useIssueReasonCodes();
  /* 조회 상자 위 오른쪽 줄 — [폐기 요청] 오른쪽에 「⋯」(배치)를 넣는다(사용자 지시). 그려진 뒤에야 잡힌다. */
  const [headRow, setHeadRow] = useState<HTMLDivElement | null>(null);
  const [reRequest, setReRequest] = useState<ReRequestTarget | null>(null);

  const history = useIssueHistory(page, itemTypeCodes, search, view);
  /*
   * 처리를 기다리는 폐기 판정 — 없으면 [폐기 요청]을 세우지 않는다(빈 요청 창을 띄우지 않는다 · 사용자 지시).
   * 요청 창의 첫 쪽과 같은 조회라 창을 열 때 다시 묻지 않는다. 다른 화면(결재 반려 · 처분 판정)에서 늘 수 있어 열 때 새로 읽는다.
   */
  const targets = useDisposalTargets(1, itemTypeCodes, null, true);
  /* 읽는 동안에는 세우지 않는다(섰다 사라지지 않게). 읽지 못했으면 세운다 — 요청 창이 다시 읽고 오류를 보인다. */
  const canRequest = targets.isError || (targets.data?.items.length ?? 0) > 0;
  const { refetch: refetchTargets } = targets;
  useEffect(() => {
    void refetchTargets();
  }, [refetchTargets]);
  const rows = useMemo(() => history.data?.items ?? [], [history.data]);
  const approvals = useApprovalStatuses(
    rows.map((row) => row.approvalRequestId).filter((id): id is number => id !== null),
  );

  /* 이력을 다시 읽으면 고른 전표가 사라질 수 있다 — 남아 있지 않으면 고름을 푼다. */
  useEffect(() => {
    if (history.data === undefined) return;
    const present = new Set(rows.map((row) => row.goodsIssueId));
    setSelectedIssueIds((current) => {
      const kept = current.filter((id) => present.has(id));
      return kept.length === current.length ? current : kept;
    });
  }, [rows, history.data]);

  const changed = (): void => {
    void history.refetch();
    onChanged();
  };

  return (
    <>
      <Dialog
        className="disposal-batch-dialog dialog-icon-delete-sweep"
        open={!isRequesting}
        size="lg"
        onClose={onClose}
        closeOnBackdropClick={false}
        title={t.batch.title}
        footer={
          <Button variant="outlined" onClick={onClose}>
            {t.request.close}
          </Button>
        }
      >
        <div ref={setHeadRow} className="disposal-batch-head">
          {canRequest && (
            <Button
              size="sm"
              leadingIcon={<Icon name="delete_sweep" size={18} />}
              onClick={() => setIsRequesting(true)}
            >
              {t.request.open}
            </Button>
          )}
        </div>
        <HistoryPane
          rows={rows}
          page={history.data?.page ?? { page, size: view.size, total: 0 }}
          onChangePage={(next) => {
            setPage(next);
            setSelectedIssueIds([]);
          }}
          view={view}
          onChangeView={(next) => {
            setView(next);
            setPage(1);
            setSelectedIssueIds([]);
          }}
          layoutTarget={headRow}
          search={search}
          onSearch={(next) => {
            setSearch(next);
            setPage(1);
            setSelectedIssueIds([]);
          }}
          selectedIds={selectedIssueIds}
          isLoading={history.isPending}
          error={
            history.isError ? (
              <AlertBanner
                variant="error"
                action={
                  <Button variant="outlined" size="sm" onClick={() => void history.refetch()}>
                    {messages.common.retry}
                  </Button>
                }
              >
                {t.history.loadFailed}
              </AlertBanner>
            ) : null
          }
          reasons={issueReasons}
          onSelect={setSelectedIssueIds}
          approvalOf={(row) =>
            row.approvalRequestId === null ? null : approvals.statusOf(row.approvalRequestId)
          }
          onChanged={changed}
          onRequest={setReRequest}
        />
      </Dialog>
      {/* 요청 창은 열 때만 세운다 — 창이 쓰는 참조(거래처 · 결재선 · 코드)를 이력만 보는 동안 부르지 않게. */}
      {/* 반려 전표의 [폐기 요청] — 그 전표를 만든 판정 하나로 연다(사용자 지시). */}
      {reRequest !== null && (
        <DisposalRequestDialog
          open
          itemTypeCodes={itemTypeCodes}
          decisionId={reRequest.decisionId}
          lotId={reRequest.lotId}
          onClose={() => setReRequest(null)}
          onDone={() => {
            setReRequest(null);
            changed();
          }}
        />
      )}
      {isRequesting && (
        <DisposalRequestDialog
          open
          itemTypeCodes={itemTypeCodes}
          onClose={() => setIsRequesting(false)}
          onChanged={changed}
          onDone={() => {
            setIsRequesting(false);
            changed();
          }}
        />
      )}
    </>
  );
};
