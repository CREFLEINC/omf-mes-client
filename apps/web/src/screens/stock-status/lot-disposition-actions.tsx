import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { DisposalRequestDialog } from '../product-disposal-request/request-dialog';
import { ReinstatementDialog } from '../stock-reinstatement/reinstatement-dialog';
import { balanceKeys, lotKeys } from './queries';

const t = messages.stockStatus;

/** 처분 판정 중 이 LOT 에 처리가 남은 것 — 재등록 · 폐기 요청 단추를 켜는 근거다. */
export const lotPendingKeys = {
  all: ['stock-status-lot-pending'] as const,
  of: (lotId: number, scope: StockScope) => ['stock-status-lot-pending', lotId, scope] as const,
};

interface PendingDecision {
  dispositionDecisionId: number;
  dispositionTypeCode: string;
}

/*
 * 처리 대기 판정 — 서버의 `actionPending` 이 「처리 대기만」과 같은 식으로 가른다(omf-all-around#375). 정상 · 특채는
 * 재등록 잔량이 남은 것, 폐기는 살아 있는 폐기 요청이 없는 것이다. 화면이 수량을 다시 셈하지 않는다.
 */
const useLotPendingDecisions = (lotId: number, scope: StockScope) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotPendingKeys.of(lotId, scope),
    queryFn: async (): Promise<PendingDecision[]> => {
      const data = await runRequest(() =>
        client.GET('/quality/disposition-decisions', {
          params: {
            query: {
              lotId,
              actionPending: true,
              itemTypeCode: [...STOCK_SCOPE_ITEM_TYPES[scope]],
              size: 50,
            },
          },
        }),
      );

      return data.items.map((item) => ({
        dispositionDecisionId: item.dispositionDecisionId,
        dispositionTypeCode: item.dispositionTypeCode,
      }));
    },
  });
};

export interface LotDispositionActionsProps {
  lotId: number;
  scope: StockScope;
}

/**
 * 현황 관리 LOT 상세의 [재등록] · [폐기 요청](omf-all-around#375 · 명세 4장). 누르면 반품·클레임에서 쓰던 입력 창이
 * 그대로 열린다. 켜지는 조건은 그 LOT 의 처리 대기 판정이다 — 정상 · 특채면 [재등록], 폐기면 [폐기 요청].
 * 저장하면 잔액 목록 · LOT 상세 · 이 판정 목록을 다시 부른다(처리를 다 하면 「처리 대기만」에서 빠진다).
 */
export const LotDispositionActions = ({ lotId, scope }: LotDispositionActionsProps) => {
  const queryClient = useQueryClient();
  const pending = useLotPendingDecisions(lotId, scope);
  const [reinstateId, setReinstateId] = useState<number | null>(null);
  const [disposalId, setDisposalId] = useState<number | null>(null);

  const decisions = pending.data ?? [];
  const reinstatable = decisions.find(
    (decision) =>
      decision.dispositionTypeCode === 'NORMAL' || decision.dispositionTypeCode === 'CONCESSION',
  );
  const scrap = decisions.find((decision) => decision.dispositionTypeCode === 'SCRAP');

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: balanceKeys.all });
    void queryClient.invalidateQueries({ queryKey: lotKeys.detail(lotId) });
    void queryClient.invalidateQueries({ queryKey: lotPendingKeys.all });
  };

  return (
    <div className="stock-status-lot-actions">
      <Button
        size="sm"
        disabled={reinstatable === undefined}
        onClick={() => setReinstateId(reinstatable?.dispositionDecisionId ?? null)}
      >
        {t.actions.reinstate}
      </Button>
      <Button
        size="sm"
        variant="outlined"
        disabled={scrap === undefined}
        onClick={() => setDisposalId(scrap?.dispositionDecisionId ?? null)}
      >
        {t.actions.requestDisposal}
      </Button>
      {/* 창은 열 때만 세운다 — 세워 두면 LOT 을 고를 때마다 창이 쓰는 참조(거래처 · 결재선 · 코드)를 부른다. */}
      {reinstateId !== null && (
        <ReinstatementDialog
          decisionId={reinstateId}
          onClose={() => setReinstateId(null)}
          onDone={() => {
            setReinstateId(null);
            refresh();
          }}
        />
      )}
      {disposalId !== null && (
        <DisposalRequestDialog
          open
          itemTypeCodes={STOCK_SCOPE_ITEM_TYPES[scope]}
          decisionId={disposalId}
          lotId={lotId}
          onClose={() => setDisposalId(null)}
          onDone={() => {
            setDisposalId(null);
            refresh();
          }}
        />
      )}
    </div>
  );
};
