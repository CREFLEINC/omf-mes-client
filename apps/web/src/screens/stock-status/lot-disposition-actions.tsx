import { Button, Dialog, Icon, Radio, RadioGroup } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { DisposalRequestDialog } from '../product-disposal-request/request-dialog';
import { ReinstatementDialog } from '../stock-reinstatement/reinstatement-dialog';
import { lookupKeys } from './lookups';
import { balanceKeys, lotKeys, transactionKeys } from './queries';

const t = messages.stockStatus;

/**
 * 처리 대기 판정을 찾는 범위 — LOT 하나(LOT별 상세) 또는 창고 · 품목(품목별 · 위치별에서 고른 줄).
 * `null` 이면 아직 고른 것이 없다 — 묻지 않고 두 단추를 잠근다.
 */
export type DispositionTarget = { lotId: number } | { warehouseId: number; itemId: number } | null;

/** 처분 판정 중 이 범위에 처리가 남은 것 — 재등록 · 폐기 요청 단추를 켜는 근거다. */
export const lotPendingKeys = {
  all: ['stock-status-lot-pending'] as const,
  of: (target: DispositionTarget, scope: StockScope) =>
    ['stock-status-lot-pending', target, scope] as const,
};

export interface PendingDecision {
  dispositionDecisionId: number;
  dispositionTypeCode: string;
  lotId: number | null;
  lotNo: string | null;
  decisionQty: number;
}

/*
 * 처리 대기 판정 — 서버의 `actionPending` 이 「처리 대기만」과 같은 식으로 가른다(omf-all-around#375). 정상 · 특채는
 * 재등록 잔량이 남은 것, 폐기는 살아 있는 폐기 요청이 없는 것이다. 화면이 수량을 다시 셈하지 않는다.
 */
export const usePendingDecisions = (target: DispositionTarget, scope: StockScope) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotPendingKeys.of(target, scope),
    enabled: target !== null,
    queryFn: async (): Promise<PendingDecision[]> => {
      /*
       * 쪽을 끝까지 받는다 — 첫 50건만 받으면 그 뒤 판정이 말없이 빠진다(사용자 지시 · omf-all-around#405).
       * 상한은 `fetchAllPages` 기본값(5,000건)이며 넘어도 화면에 따로 알리지 않는다(새 문구 없음 · PR #1893 리뷰 Minor 3).
       */
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/disposition-decisions', {
            params: {
              query: {
                ...target,
                actionPending: true,
                itemTypeCode: [...STOCK_SCOPE_ITEM_TYPES[scope]],
                page,
                size,
              },
            },
          }),
        ),
      );

      return data.items.map((item) => ({
        dispositionDecisionId: item.dispositionDecisionId,
        dispositionTypeCode: item.dispositionTypeCode,
        lotId: item.lotId ?? null,
        lotNo: item.lotNo ?? null,
        decisionQty: item.decisionQty,
      }));
    },
  });
};

const NO_LOTS = new Set<number>();

/**
 * 판정 LOT 가운데 불량창고에 재고가 있는 것 — 재등록은 불량창고 재고만 되돌린다(서버 409 INVALID_STATE · omf-all-around#397).
 * LOT 상세면 그 LOT, 품목 · 위치별 줄이면 그 품목 잔액을 **한 번** 읽는다(판정 LOT 수만큼 부르지 않는다).
 * - `undefined`: 아직 오는 중 — 단추도 안내도 내지 않는다
 * - `null`: 못 읽었거나 잘렸다 — 가르지 않고 예전처럼 단추를 세워 서버 판정(409 문구)에 맡긴다
 * 재등록 · 폐기 저장 뒤 `balanceKeys.all` 로 함께 다시 읽는다.
 */
const useLotsWithDefectStock = (
  target: DispositionTarget,
  enabled: boolean,
): Set<number> | null | undefined => {
  const { client } = useApiClient();
  const balanceScope =
    target === null
      ? null
      : 'lotId' in target
        ? { lotId: target.lotId }
        : { itemId: target.itemId };
  /* 창고 선택칸 목록은 한 쪽(50건)만 받아 불량창고가 잘릴 수 있다 — 불량창고만 끝까지 따로 받는다. */
  const warehouses = useQuery({
    queryKey: lookupKeys.defectWarehouses,
    enabled,
    queryFn: () =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/warehouses', {
            params: { query: { isDefect: true, includeInactive: true, page, size } },
          }),
        ),
      ),
  });
  const balances = useQuery({
    queryKey: [...balanceKeys.all, 'defect-stock', balanceScope] as const,
    enabled: enabled && balanceScope !== null,
    queryFn: () => {
      if (balanceScope === null) throw new Error('범위가 없으면 잔액을 묻지 않습니다.');
      return fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/inventory/balances', {
            params: { query: { ...balanceScope, groupBy: 'LOCATION', page, size } },
          }),
        ),
      );
    },
  });

  if (!enabled) return NO_LOTS;
  if (warehouses.isError || balances.isError) return null;
  if (warehouses.data === undefined || balances.data === undefined) return undefined;
  if (warehouses.data.truncated || balances.data.truncated) return null;
  const defect = new Set(
    warehouses.data.items.filter((item) => item.isDefect).map((item) => item.warehouseId),
  );
  return new Set(
    balances.data.items.flatMap((row) =>
      row.lotId != null &&
      row.warehouseId != null &&
      defect.has(row.warehouseId) &&
      row.onHandQty > 0
        ? [row.lotId]
        : [],
    ),
  );
};

const isReinstatable = (decision: PendingDecision): boolean =>
  decision.dispositionTypeCode === 'NORMAL' || decision.dispositionTypeCode === 'CONCESSION';

const isScrap = (decision: PendingDecision): boolean => decision.dispositionTypeCode === 'SCRAP';

type Action = 'reinstate' | 'disposal';

interface PickDialogProps {
  action: Action;
  decisions: PendingDecision[];
  onClose: () => void;
  onPick: (decision: PendingDecision) => void;
}

/** 고른 줄에 처리 대기 판정이 여럿이면 어느 LOT 의 판정인지 먼저 고른다. */
const PickDialog = ({ action, decisions, onClose, onPick }: PickDialogProps) => {
  const [value, setValue] = useState(String(decisions[0]?.dispositionDecisionId ?? ''));
  const picked = decisions.find((decision) => String(decision.dispositionDecisionId) === value);

  return (
    <Dialog
      open
      /* 긴 LOT 번호가 창 밖으로 잘리지 않게 넓히고, 넘치면 줄 안에서 접는다(사용자 지시). */
      size="md"
      className="stock-status-pick-dialog"
      onClose={onClose}
      title={action === 'reinstate' ? t.pick.reinstateTitle : t.pick.disposalTitle}
      closeOnBackdropClick={false}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {t.pick.close}
          </Button>
          <Button
            disabled={picked === undefined}
            onClick={() => {
              if (picked !== undefined) onPick(picked);
            }}
          >
            {t.pick.next}
          </Button>
        </>
      }
    >
      <RadioGroup
        name="stock-status-pick-decision"
        value={value}
        aria-label={action === 'reinstate' ? t.pick.reinstateTitle : t.pick.disposalTitle}
        onChange={setValue}
      >
        {decisions.map((decision) => (
          <Radio
            key={decision.dispositionDecisionId}
            value={String(decision.dispositionDecisionId)}
          >
            {t.pick.option(
              decision.lotNo ?? t.values.noLot,
              t.pick.types[decision.dispositionTypeCode as keyof typeof t.pick.types] ??
                decision.dispositionTypeCode,
              decision.decisionQty,
            )}
          </Radio>
        ))}
      </RadioGroup>
    </Dialog>
  );
};

export interface LotDispositionActionsProps {
  target: DispositionTarget;
  scope: StockScope;
  /**
   * 한쪽 단추만 — 정보 탭은 [재등록]만, 「폐기 전표 관리」 탭은 [폐기 요청]만 세운다(사용자 지시 · omf-all-around#395).
   * 「폐기 전표 관리」 탭은 판정이 없을 때 안내 한 줄도 내지 않는다(할 수 없는 단추를 세우지 않는다).
   */
  only?: Action;
}

/**
 * 현황 관리의 [재등록] · [폐기 요청](omf-all-around#375 · 명세 4장). LOT별 보기에서는 LOT 상세 맨 위에, 품목별 · 위치별
 * 보기에서는 보기 탭 줄 오른쪽에 선다(고른 줄의 창고 · 품목으로 찾는다). 켜지는 조건은 그 범위의 처리 대기 판정이다 —
 * 정상 · 특채면 [재등록], 폐기면 [폐기 요청]. 판정이 여럿이면 고르는 창을 먼저 연다. 누르면 반품·클레임에서 쓰던 입력
 * 창이 그대로 열리고, 저장하면 잔액 목록 · LOT 상세 · 이 판정 목록을 다시 부른다.
 */
export const LotDispositionActions = ({ target, scope, only }: LotDispositionActionsProps) => {
  const queryClient = useQueryClient();
  const pending = usePendingDecisions(target, scope);
  const [picking, setPicking] = useState<Action | null>(null);
  const [reinstate, setReinstate] = useState<PendingDecision | null>(null);
  const [disposal, setDisposal] = useState<PendingDecision | null>(null);

  const decisions = target === null ? [] : (pending.data ?? []);
  /* 탭마다 한쪽 단추만 — 정보 탭은 [재등록], 「폐기 전표 관리」 탭은 [폐기 요청](사용자 지시 · omf-all-around#395). */
  const reinstatableDecisions = only === 'disposal' ? [] : decisions.filter(isReinstatable);
  const scrap = only === 'reinstate' ? [] : decisions.filter(isScrap);
  /*
   * 재고가 불량창고에 없는 LOT 의 판정은 재등록 단추를 세우지 않고 안내만 낸다(사용자 지시 2026-12-03 ·
   * omf-all-around#397). LOT 이 없는 판정은 가를 수 없어 그대로 둔다.
   */
  const lotsWithDefectStock = useLotsWithDefectStock(
    target,
    reinstatableDecisions.some((decision) => decision.lotId !== null),
  );
  /*
   * 재고가 불량창고에 없는 LOT 의 판정은 고르는 창에도 넣지 않는다 — 골라도 저장이 늘 409 다(의도).
   * 못 읽었으면(`null`) 가르지 않는다.
   */
  const reinstatable =
    lotsWithDefectStock === undefined
      ? []
      : lotsWithDefectStock === null
        ? reinstatableDecisions
        : reinstatableDecisions.filter(
            (decision) => decision.lotId === null || lotsWithDefectStock.has(decision.lotId),
          );
  /* 저장 직후 판정 목록을 다시 받는 동안에는 내지 않는다 — 잔액이 먼저 와 잠깐 깜빡이지 않게. */
  const notInDefectWarehouse =
    lotsWithDefectStock instanceof Set &&
    !pending.isFetching &&
    reinstatableDecisions.length > 0 &&
    reinstatable.length === 0;

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: balanceKeys.all });
    void queryClient.invalidateQueries({ queryKey: lotPendingKeys.all });
    /* 재등록은 수불을 남긴다 — 고른 LOT의 이력도 새로고침 없이 보이게 한다(omf-all-around#388). */
    void queryClient.invalidateQueries({ queryKey: transactionKeys.listAll });
    for (const decision of [reinstate, disposal]) {
      if (decision?.lotId != null) {
        void queryClient.invalidateQueries({ queryKey: lotKeys.detail(decision.lotId) });
      }
    }
  };

  const start = (action: Action, candidates: PendingDecision[]): void => {
    const only = candidates.length === 1 ? candidates[0] : undefined;
    if (only === undefined) {
      setPicking(action);
      return;
    }
    if (action === 'reinstate') setReinstate(only);
    else setDisposal(only);
  };

  return (
    <div className="stock-status-lot-actions">
      {/*
       * 할 수 없는 일의 단추는 세우지 않는다 — 처리 대기 판정이 없으면 단추 대신 안내 한 줄(사용자 지시 2026-12-02).
       * 판정을 읽는 동안에는 아무것도 내지 않는다(「없습니다」로 깜빡이지 않게).
       */}
      {reinstatable.length > 0 && (
        <Button
          size="sm"
          leadingIcon={<Icon name="undo" size={18} />}
          onClick={() => {
            start('reinstate', reinstatable);
          }}
        >
          {t.actions.reinstate}
        </Button>
      )}
      {scrap.length > 0 && (
        <Button
          size="sm"
          /* 「폐기 전표 관리」 탭에서는 [일괄 폐기] 팝업의 [폐기 요청]과 같은 모양(사용자 지시 — 디자인 통일). */
          variant={only === 'disposal' ? 'filled' : 'outlined'}
          leadingIcon={<Icon name={only === 'disposal' ? 'delete_sweep' : 'delete'} size={18} />}
          onClick={() => {
            start('disposal', scrap);
          }}
        >
          {t.actions.requestDisposal}
        </Button>
      )}
      {notInDefectWarehouse && (
        <p className="iqc-inspection-action-note" data-tone="info" role="status">
          <Icon name="info" size={16} aria-hidden />
          {t.actions.notInDefectWarehouse}
        </p>
      )}
      {only !== 'disposal' &&
        target !== null &&
        pending.isSuccess &&
        reinstatableDecisions.length === 0 &&
        scrap.length === 0 && (
          <p className="iqc-inspection-action-note" data-tone="info" role="status">
            <Icon name="info" size={16} aria-hidden />
            {only === 'reinstate' ? t.actions.noReinstate : t.actions.noDisposition}
          </p>
        )}
      {picking !== null && (
        <PickDialog
          action={picking}
          decisions={picking === 'reinstate' ? reinstatable : scrap}
          onClose={() => {
            setPicking(null);
          }}
          onPick={(decision) => {
            if (picking === 'reinstate') setReinstate(decision);
            else setDisposal(decision);
            setPicking(null);
          }}
        />
      )}
      {/* 창은 열 때만 세운다 — 세워 두면 고를 때마다 창이 쓰는 참조(거래처 · 결재선 · 코드)를 부른다. */}
      {reinstate !== null && (
        <ReinstatementDialog
          decisionId={reinstate.dispositionDecisionId}
          onClose={() => {
            setReinstate(null);
          }}
          onDone={() => {
            refresh();
            setReinstate(null);
          }}
        />
      )}
      {disposal !== null && (
        <DisposalRequestDialog
          open
          itemTypeCodes={STOCK_SCOPE_ITEM_TYPES[scope]}
          decisionId={disposal.dispositionDecisionId}
          lotId={disposal.lotId}
          onClose={() => {
            setDisposal(null);
          }}
          onDone={() => {
            refresh();
            setDisposal(null);
          }}
        />
      )}
    </div>
  );
};
