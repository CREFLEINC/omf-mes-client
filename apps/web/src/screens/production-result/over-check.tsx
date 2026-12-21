import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { PuConfirm } from '../../patterns/pop-uniform';
import { runRequest } from '../../patterns/request';
import { formatQty } from './quantity-draft';

export type ResultCheck = components['schemas']['WorkOrderResultCheck'];

export interface ResultCheckQuery {
  workOrderId: number;
  goodQty: number;
  productionResultId?: number;
}

export const OVER_CHECK_TIMEOUT_MS = 4000;

const t = messages.productionResult.flow.overCheck;

const withinTimeout = <T,>(work: Promise<T>, ms: number): Promise<T | null> =>
  new Promise((resolve) => {
    const timer = globalThis.setTimeout(() => resolve(null), ms);
    work.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      () => {
        globalThis.clearTimeout(timer);
        resolve(null);
      },
    );
  });

export const useResultOverCheck = (): ((
  query: ResultCheckQuery,
) => Promise<ResultCheck | null>) => {
  const { client } = useApiClient();

  return useCallback(
    (query: ResultCheckQuery) =>
      withinTimeout(
        runRequest(() =>
          client.GET('/production/work-orders/{workOrderId}/result-check', {
            params: {
              path: { workOrderId: query.workOrderId },
              query:
                query.productionResultId === undefined
                  ? { goodQty: query.goodQty }
                  : { goodQty: query.goodQty, productionResultId: query.productionResultId },
            },
          }),
        ),
        OVER_CHECK_TIMEOUT_MS,
      ),
    [client],
  );
};

export const isOverOrder = (check: ResultCheck | null): check is ResultCheck =>
  check !== null && check.overQty > 0;

const withUnit = (qty: number, uomLabel: string): string => `${formatQty(qty)} ${uomLabel}`.trim();

export const OverOrderConfirm = ({
  check,
  uomLabel,
  onSave,
  onCancel,
}: {
  check: ResultCheck;
  uomLabel: string;
  onSave: () => void;
  onCancel: () => void;
}) => (
  <PuConfirm
    title={t.title}
    confirmLabel={t.save}
    cancelLabel={t.cancel}
    onConfirm={onSave}
    onCancel={onCancel}
  >
    {t.lead(
      withUnit(check.orderQty, uomLabel),
      withUnit(check.projectedGoodQty, uomLabel),
      withUnit(check.overQty, uomLabel),
    )}
  </PuConfirm>
);
