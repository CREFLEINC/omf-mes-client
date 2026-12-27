import { Button, Dialog, Icon, Radio, RadioGroup } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import { STOCK_SCOPE_ITEM_TYPES, type StockScope } from '../../patterns/stock-scope';
import { DisposalRequestDialog } from '../product-disposal-request/request-dialog';
import { ReinstatementDialog } from '../stock-reinstatement/reinstatement-dialog';
import { InterplantReturnDialog } from './interplant-return-dialog';
import { lookupKeys } from './lookups';
import { balanceKeys, lotKeys, transactionKeys } from './queries';

const t = messages.stockStatus;

export type DispositionTarget = { lotId: number } | { warehouseId: number; itemId: number } | null;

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
  nonconformanceId: number;
  isInterplantReturn: boolean;
}

export const usePendingDecisions = (target: DispositionTarget, scope: StockScope) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotPendingKeys.of(target, scope),
    enabled: target !== null,
    queryFn: async ({ signal }): Promise<PendingDecision[]> => {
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
            signal,
          }),
        ),
      );

      return data.items.map((item) => ({
        dispositionDecisionId: item.dispositionDecisionId,
        dispositionTypeCode: item.dispositionTypeCode,
        lotId: item.lotId ?? null,
        lotNo: item.lotNo ?? null,
        decisionQty: item.decisionQty,
        nonconformanceId: item.nonconformanceId,
        isInterplantReturn: item.returnMethodCode === 'INTERPLANT_RETURN',
      }));
    },
  });
};

const NO_LOTS = new Set<number>();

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
  const warehouses = useQuery({
    queryKey: lookupKeys.defectWarehouses,
    enabled,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/warehouses', {
            params: { query: { isDefect: true, includeInactive: true, page, size } },
            signal,
          }),
        ),
      ),
  });
  const balances = useQuery({
    queryKey: [...balanceKeys.all, 'defect-stock', balanceScope] as const,
    enabled: enabled && balanceScope !== null,
    queryFn: ({ signal }) => {
      if (balanceScope === null) throw new Error('범위가 없으면 잔액을 묻지 않습니다.');
      return fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/inventory/balances', {
            params: { query: { ...balanceScope, groupBy: 'LOCATION', page, size } },
            signal,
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

const REINSTATABLE_TYPE_CODES: readonly string[] = ['NORMAL', 'CONCESSION', 'REWORK'];

const isReinstatable = (decision: PendingDecision): boolean =>
  REINSTATABLE_TYPE_CODES.includes(decision.dispositionTypeCode);

const isScrap = (decision: PendingDecision): boolean => decision.dispositionTypeCode === 'SCRAP';

const isSupplierReturn = (decision: PendingDecision): boolean =>
  decision.dispositionTypeCode === 'RETURN' && !decision.isInterplantReturn;

const SUPPLIER_RETURN_PATH = '/logistics/supplier-return';

export const supplierReturnPathOf = (goodsReceiptId: number | null): string =>
  goodsReceiptId === null
    ? SUPPLIER_RETURN_PATH
    : `${SUPPLIER_RETURN_PATH}?${new URLSearchParams({ gr: String(goodsReceiptId) }).toString()}`;

const useOpenSupplierReturn = (decisions: readonly PendingDecision[]): (() => void) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const lotNo = decisions.find((decision) => decision.lotNo !== null)?.lotNo ?? null;

  return () => {
    const latestReceiptOf = async (): Promise<number | null> => {
      if (lotNo === null) return null;

      const data = await queryClient.fetchQuery({
        queryKey: ['stock-status-lot-receipt', lotNo] as const,
        queryFn: () =>
          runRequest(() =>
            client.GET('/logistics/goods-receipt-lines', {
              params: { query: { lotNo, page: 1, size: 1 } },
            }),
          ),
      });

      return data.items[0]?.goodsReceiptId ?? null;
    };

    void latestReceiptOf()
      .catch(() => null)
      .then((goodsReceiptId) => navigate(supplierReturnPathOf(goodsReceiptId)));
  };
};

type Action = 'reinstate' | 'disposal' | 'interplantReturn';

const PICK_TITLES: Record<Action, string> = {
  reinstate: t.pick.reinstateTitle,
  disposal: t.pick.disposalTitle,
  interplantReturn: t.pick.interplantReturnTitle,
};

interface PickDialogProps {
  action: Action;
  decisions: PendingDecision[];
  onClose: () => void;
  onPick: (decision: PendingDecision) => void;
}

const PickDialog = ({ action, decisions, onClose, onPick }: PickDialogProps) => {
  const [value, setValue] = useState(String(decisions[0]?.dispositionDecisionId ?? ''));
  const picked = decisions.find((decision) => String(decision.dispositionDecisionId) === value);

  return (
    <Dialog
      open
      size="md"
      className="stock-status-pick-dialog"
      onClose={onClose}
      title={PICK_TITLES[action]}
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
        aria-label={PICK_TITLES[action]}
        onChange={setValue}
      >
        {decisions.map((decision) => (
          <Radio
            key={decision.dispositionDecisionId}
            value={String(decision.dispositionDecisionId)}
          >
            {t.pick.option(
              decision.lotNo ?? t.values.noLot,
              decision.isInterplantReturn
                ? t.actions.interplantReturn
                : (t.pick.types[decision.dispositionTypeCode as keyof typeof t.pick.types] ??
                    decision.dispositionTypeCode),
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
  only?: Exclude<Action, 'interplantReturn'>;
  hideEmptyNote?: boolean;
}

export const LotDispositionActions = ({
  target,
  scope,
  only,
  hideEmptyNote = false,
}: LotDispositionActionsProps) => {
  const queryClient = useQueryClient();
  const pending = usePendingDecisions(target, scope);
  const [picking, setPicking] = useState<Action | null>(null);
  const [reinstate, setReinstate] = useState<PendingDecision | null>(null);
  const [disposal, setDisposal] = useState<PendingDecision | null>(null);
  const [interplant, setInterplant] = useState<PendingDecision | null>(null);

  const decisions = target === null ? [] : (pending.data ?? []);
  const reinstatableDecisions = only === 'disposal' ? [] : decisions.filter(isReinstatable);
  const scrap = only === 'reinstate' ? [] : decisions.filter(isScrap);
  const supplierReturns = only === undefined ? decisions.filter(isSupplierReturn) : [];
  const interplantReturns =
    only === undefined ? decisions.filter((decision) => decision.isInterplantReturn) : [];
  const openSupplierReturn = useOpenSupplierReturn(supplierReturns);
  const lotsWithDefectStock = useLotsWithDefectStock(
    target,
    reinstatableDecisions.some((decision) => decision.lotId !== null),
  );
  const reinstatable =
    lotsWithDefectStock === undefined
      ? []
      : lotsWithDefectStock === null
        ? reinstatableDecisions
        : reinstatableDecisions.filter(
            (decision) => decision.lotId === null || lotsWithDefectStock.has(decision.lotId),
          );
  const notInDefectWarehouse =
    lotsWithDefectStock instanceof Set &&
    !pending.isFetching &&
    reinstatableDecisions.length > 0 &&
    reinstatable.length === 0;

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: balanceKeys.all });
    void queryClient.invalidateQueries({ queryKey: lotPendingKeys.all });
    void queryClient.invalidateQueries({ queryKey: transactionKeys.listAll });
    for (const decision of [reinstate, disposal, interplant]) {
      if (decision?.lotId != null) {
        void queryClient.invalidateQueries({ queryKey: lotKeys.detail(decision.lotId) });
      }
    }
  };

  const open = (action: Action, decision: PendingDecision): void => {
    if (action === 'reinstate') setReinstate(decision);
    else if (action === 'disposal') setDisposal(decision);
    else setInterplant(decision);
  };

  const start = (action: Action, candidates: PendingDecision[]): void => {
    const only = candidates.length === 1 ? candidates[0] : undefined;
    if (only === undefined) {
      setPicking(action);
      return;
    }
    open(action, only);
  };

  return (
    <div className="stock-status-lot-actions">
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
          variant={only === 'disposal' ? 'filled' : 'outlined'}
          leadingIcon={<Icon name={only === 'disposal' ? 'delete_sweep' : 'delete'} size={18} />}
          onClick={() => {
            start('disposal', scrap);
          }}
        >
          {t.actions.requestDisposal}
        </Button>
      )}
      {supplierReturns.length > 0 && (
        <Button
          size="sm"
          variant="outlined"
          leadingIcon={<Icon name="local_shipping" size={18} />}
          onClick={openSupplierReturn}
        >
          {t.actions.supplierReturn}
        </Button>
      )}
      {interplantReturns.length > 0 && (
        <Button
          size="sm"
          variant="outlined"
          leadingIcon={<Icon name="local_shipping" size={18} />}
          onClick={() => {
            start('interplantReturn', interplantReturns);
          }}
        >
          {t.actions.interplantReturn}
        </Button>
      )}
      {notInDefectWarehouse && (
        <p className="iqc-inspection-action-note" data-tone="info" role="status">
          <Icon name="info" size={16} aria-hidden />
          {t.actions.notInDefectWarehouse}
        </p>
      )}
      {!hideEmptyNote &&
        only !== 'disposal' &&
        target !== null &&
        pending.isSuccess &&
        reinstatableDecisions.length === 0 &&
        scrap.length === 0 &&
        supplierReturns.length === 0 &&
        interplantReturns.length === 0 && (
          <p className="iqc-inspection-action-note" data-tone="info" role="status">
            <Icon name="info" size={16} aria-hidden />
            {only === 'reinstate' ? t.actions.noReinstate : t.actions.noDisposition}
          </p>
        )}
      {picking !== null && (
        <PickDialog
          action={picking}
          decisions={
            picking === 'reinstate'
              ? reinstatable
              : picking === 'disposal'
                ? scrap
                : interplantReturns
          }
          onClose={() => {
            setPicking(null);
          }}
          onPick={(decision) => {
            open(picking, decision);
            setPicking(null);
          }}
        />
      )}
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
      {interplant !== null && (
        <InterplantReturnDialog
          decisionId={interplant.dispositionDecisionId}
          nonconformanceId={interplant.nonconformanceId}
          onClose={() => {
            setInterplant(null);
          }}
          onDone={() => {
            refresh();
            setInterplant(null);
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
