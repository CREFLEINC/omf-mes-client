import { isForbidden } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { rowsBefore, usePaused, usePcPage } from '../../patterns/pop-pc';
import { toApiError } from '../../patterns/request';
import { lineOf, type ReturnLine } from './lines';
import {
  useReturnLookup,
  useReturnWorkOrderLots,
  useReturnWorkOrders,
  type ReturnWorkOrder,
  type ReturnWorkOrderLot,
} from './queries';
import { returnReasonOf } from './reason';
import type { UnitPeriod } from '../pop-work-history/period';

const words = () => messages.materialReturn;

const QUERY_PAUSE_MS = 300;
const ROW_PAUSE_MS = 120;

export const useWorkOrderPick = ({
  lines,
  onAdd,
  onError,
}: {
  lines: readonly ReturnLine[];
  onAdd: (lines: readonly ReturnLine[]) => void;
  onError: (text: string) => void;
}) => {
  const [query, setQuery] = useState('');
  const [dates, setDates] = useState<UnitPeriod | null>(null);
  const [workOrder, setWorkOrder] = useState<ReturnWorkOrder | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [seenNos, setSeenNos] = useState<ReadonlyMap<number, string>>(new Map());
  const [isAdding, setAdding] = useState(false);

  const settledQuery = usePaused(query, QUERY_PAUSE_MS);
  const page = usePcPage([settledQuery, dates], () => {
    choose(null);
  });
  const workOrders = useReturnWorkOrders(settledQuery, true, dates, page);
  const foundRows = workOrders.data?.items ?? [];
  const before = rowsBefore(page);
  const workOrderRows = dates === null ? foundRows : foundRows.slice(before, before + page.size);
  const settledId = usePaused(workOrder?.workOrderId ?? null, ROW_PAUSE_MS);
  const lots = useReturnWorkOrderLots(settledId);
  const lookup = useReturnLookup();

  const lotRows = workOrder !== null && workOrder.workOrderId === settledId ? lots.data : undefined;

  const isAdded = (lotId: number): boolean =>
    lines.some(
      (line) => line.lotId === lotId && line.pickedWorkOrderId === (workOrder?.workOrderId ?? null),
    );
  const chosen = (lotRows ?? []).filter((lot) => picked.has(lot.lotId) && !isAdded(lot.lotId));

  const choose = (next: ReturnWorkOrder | null): void => {
    setWorkOrder(next);
    setPicked(new Set());
  };

  const setLots = (lotIds: readonly number[], isOn: boolean): void => {
    setPicked((current) => {
      const next = new Set(current);

      for (const lotId of lotIds) {
        if (isOn) next.add(lotId);
        else next.delete(lotId);
      }

      return next;
    });
  };

  const errorTextOf = (cause: unknown, lot: ReturnWorkOrderLot): string => {
    const error = toApiError(cause);

    if (isForbidden(error)) return words().pop.forbidden;

    return `${lot.lotNo} ${returnReasonOf(error, () => lot.uom.uomCode) ?? words().pop.lookupFailed}`;
  };

  const add = async (): Promise<void> => {
    if (workOrder === null || chosen.length === 0 || isAdding) return;

    const { workOrderId, workOrderNo } = workOrder;
    const added: ReturnLine[] = [];
    let problem: string | null = null;

    setAdding(true);
    for (const lot of chosen) {
      try {
        added.push(lineOf(await lookup.mutateAsync(lot.lotNo), workOrderId));
      } catch (cause) {
        problem ??= errorTextOf(cause, lot);
      }
    }
    setAdding(false);

    setSeenNos((current) => new Map(current).set(workOrderId, workOrderNo));
    setLots(
      added.map((line) => line.lotId),
      false,
    );
    if (added.length > 0) onAdd(added);
    if (problem !== null) onError(problem);
  };

  return {
    query,
    setQuery,
    dates,
    changeDates: (next: UnitPeriod | null): void => {
      setDates(next);
      choose(null);
    },
    workOrders,
    workOrderRows,
    page,
    workOrder,
    choose,
    lots,
    lotRows,
    picked,
    chosen,
    isAdded,
    setLots,
    isAdding,
    add,
    noOf: (workOrderId: number | null): string | null =>
      workOrderId === null ? null : (seenNos.get(workOrderId) ?? null),
  };
};
