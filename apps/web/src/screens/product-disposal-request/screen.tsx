import { AlertBanner, Breadcrumb, Button, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { HubActions, useHubActionsTarget } from '../../patterns/hub-actions';
import { ScreenHeader } from '../../patterns/screen-header';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { progressSummary, toProgressSteps } from './approval-progress';
import { HistoryPane, type ApprovalView } from './history-pane';
import { useIssueReasonCodes } from './lookups';
import { useDisposalPostMutation } from './mutations';
import { useApprovalDetail, useIssueDetail, useIssueHistory } from './queries';
import { DisposalRequestDialog } from './request-dialog';
import { isProductDisposal } from './types';

const t = messages.productDisposalRequest;

/**
 * 재고 관리의 「폐기 처리」 탭(omf-all-around#375 · 명세 13장 ①) — 자재 재고 관리와 제품 재고 관리가 범위만 달리해 연다.
 * 옛 W-04-10 제품 폐기 요청 화면을 바꿨다: **처리 이력이 본문**이고, 목록 위 [폐기 요청] 단추가 요청 창을 연다.
 *
 * ⭐ **`W-01-06`(자재 폐기 요청)의 대칭이고 골격을 그대로 쓴다** — 요청 → 승인 → 기타출고 3단과
 * 「승인 완료 후에만 출고」 잠금이 같다.
 *
 * ⭐ **「승인 요청」한 번이 호출 둘이다**(§5-7) — 전표를 만들고 그 위에 상신한다(요청 창 `request-dialog.tsx`).
 *
 * ⛔ **「기타출고 처리」를 승인 «상태»로 잠그지 않는다**(통지 `#674` · 설계서 §8-6) — 상태 값을
 * 판정할 수 없는 동안 앞질러 잠그면 승인이 끝났는데도 열리지 않는다. 버튼을 열고 서버의 400 을
 * 안내로 바꾼다(J-8).
 */
export interface ProductDisposalRequestScreenProps {
  /** 메뉴 범위 — 처리 이력과 요청 대상을 이 범위의 품목유형으로 좁힌다. 없으면 좁히지 않는다. */
  scope?: StockScope;
}

export const ProductDisposalRequestScreen = ({ scope }: ProductDisposalRequestScreenProps) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const hubActionsTarget = useHubActionsTarget();
  const itemTypeCodes = scope === undefined ? undefined : STOCK_SCOPE_ITEM_TYPES[scope];
  const [isRequesting, setIsRequesting] = useState(false);
  const [selectedIssueId, setSelectedIssueId] = useState<number | null>(null);
  const issueReasons = useIssueReasonCodes();

  const history = useIssueHistory(1, itemTypeCodes);
  const historyRows = useMemo(() => history.data?.items ?? [], [history.data]);
  const selectedIssue = historyRows.find((row) => row.goodsIssueId === selectedIssueId) ?? null;
  const approvalDetail = useApprovalDetail(selectedIssue?.approvalRequestId ?? null);
  /* 잠금 토큰을 전표 상세 경로에 앉히는 자리다 — 전기가 그 토큰을 쓴다. */
  const issueDetail = useIssueDetail(selectedIssue?.goodsIssueId ?? null);

  const post = useDisposalPostMutation({
    goodsIssueId: selectedIssue?.goodsIssueId ?? null,
    onSuccess: () => {
      toast.show({ variant: 'success', description: t.issue.posted });
      void history.refetch();
      /* 출고로 재고가 줄었다 — 현황 관리가 다시 부른다. */
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
    },
  });

  /* 이력을 다시 읽으면 고른 전표가 사라질 수 있다 — 남아 있지 않으면 고름을 푼다. */
  useEffect(() => {
    const present = new Set(historyRows.map((row) => row.goodsIssueId));
    setSelectedIssueId((current) => (current !== null && present.has(current) ? current : null));
  }, [historyRows]);

  /**
   * 결재 진행의 네 갈래.
   *
   * ⛔ **「고르지 않았다」·「상신 안 했다」·「못 물었다」를 각각 다르게 말한다** — 뭉치면
   * 사용자가 결재함에 가서 없는 요청을 찾는다.
   */
  const approvalView: ApprovalView =
    selectedIssue === null
      ? { kind: 'idle' }
      : selectedIssue.approvalRequestId === null
        ? { kind: 'none' }
        : approvalDetail.isPending
          ? { kind: 'pending' }
          : approvalDetail.isError || approvalDetail.data === undefined
            ? { kind: 'failed' }
            : {
                kind: 'loaded',
                summary: progressSummary(approvalDetail.data.request),
                steps: toProgressSteps(approvalDetail.data),
              };

  const requestButton = (
    <Button
      size="sm"
      leadingIcon={<Icon name="delete_sweep" size={18} />}
      disabled={post.isSaving}
      onClick={() => setIsRequesting(true)}
    >
      {t.request.open}
    </Button>
  );

  return (
    <>
      {hubActionsTarget === null ? (
        <>
          <ScreenHeader
            title={t.title}
            breadcrumb={
              <Breadcrumb
                items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
                aria-label={messages.common.shell.breadcrumb}
              />
            }
          />
          <div className="filter-actions">{requestButton}</div>
        </>
      ) : (
        <HubActions target={hubActionsTarget}>{requestButton}</HubActions>
      )}
      {/*
       * ⛔ 승인·반려는 여기 없다(J-10) — 어디서 하는지는 「결재선」 · 「결재 진행」 옆 ⓘ 가 말한다.
       */}
      <HistoryPane
        rows={historyRows}
        selectedId={selectedIssueId}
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
        onSelect={setSelectedIssueId}
        approval={approvalView}
        post={{
          error: post.error,
          isSaving: post.isSaving,
          /*
           * ⛔ **승인 «상태»로 잠그지 않는다**(통지 #674 · §8-6) — 앞질러 막으면 승인이
           * 끝났는데도 열리지 않는다. 승인 전 여부는 서버의 400 이 말한다(J-8).
           *
           * ⭐ **다만 「상신했는가」는 «판정»이 아니라 사실이다.** `approvalRequestId` 가 있는가로
           * 보는 것은 이 화면이 이미 정본으로 쓰는 축이고(결재 진행 구획이 같은 값을 읽는다),
           * 상태 코드 파생이 아니다. 막지 않으면 **화면이 「상신하지 않은 전표입니다」를 띄운
           * 바로 그 자리에서 전기가 나간다** — 요청 창의 「전표는 만들어졌는데 상신 실패」
           * 갈래가 그런 초안을 이력에 남기므로 도달 경로가 실제로 있다.
           *
           * ⚠ 원천이 처분 판정이 아닌 전표는 질의가 이미 거르지만(omf-all-around#375), 잠금은 그대로 둔다 —
           * 남의 화면(`W-01-06`) 업무를 여기서 끝내지 않는다는 규칙의 마지막 겹이다.
           */
          lock:
            selectedIssue === null
              ? t.issue.pickRow
              : !isProductDisposal(selectedIssue)
                ? t.issue.notOurs
                : selectedIssue.approvalRequestId === null
                  ? t.issue.notSubmitted
                  : issueDetail.isPending
                    ? t.issue.tokenLoading
                    : issueDetail.isError
                      ? t.issue.tokenFailed
                      : post.isSaving
                        ? t.lock.saving
                        : undefined,
          onPost: () => {
            if (selectedIssue === null) return;

            /*
             * ⛔ **여기서 시각을 찍지 않는다.** 찍어 넘기면 멱등 지문에 실려 재시도가 «두 번째
             * 전기»가 된다 — 상신 쪽에서 겪은 것과 같은 형태다. 넘기는 것은 «어느 전표인가»뿐이다.
             */
            post.write({ goodsIssueId: selectedIssue.goodsIssueId });
          },
        }}
      />
      {/* 창은 열 때만 세운다 — 세워 두면 이력만 보는 동안에도 창이 쓰는 참조(거래처 · 결재선 · 코드)를 부른다. */}
      {isRequesting && (
        <DisposalRequestDialog
          open
          itemTypeCodes={itemTypeCodes}
          onClose={() => setIsRequesting(false)}
          onDone={() => {
            setIsRequesting(false);
            void history.refetch();
            void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
          }}
        />
      )}
    </>
  );
};
