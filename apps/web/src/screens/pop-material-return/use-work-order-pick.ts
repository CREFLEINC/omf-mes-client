import { isForbidden } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { usePaused, usePcPage } from '../../patterns/pop-pc';
import { toApiError } from '../../patterns/request';
import { lineDefaultQtyText, lineOf, pendingQtyOf, type ReturnLine } from './lines';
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
  /** 예외용 — 생산 POP 반납이 없는 LOT 도 본다(#2798). 화면을 열 때마다 꺼짐. */
  const [showAll, setShowAll] = useState(false);

  const settledQuery = usePaused(query, QUERY_PAUSE_MS);
  const page = usePcPage([settledQuery, dates, showAll], () => {
    choose(null);
  });
  const workOrders = useReturnWorkOrders(settledQuery, true, dates, page, showAll);
  const workOrderRows = workOrders.data?.items ?? [];
  const settledId = usePaused(workOrder?.workOrderId ?? null, ROW_PAUSE_MS);
  // 보기 전환 직후처럼 고른 W/O 와 잠깐 머문 값이 다르면 묻지 않는다.
  const lots = useReturnWorkOrderLots(
    workOrder !== null && workOrder.workOrderId === settledId ? settledId : null,
    showAll,
  );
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
        const found = await lookup.mutateAsync(lot.lotNo);
        /* 라벨 수량 · 기본 수량은 이 W/O 몫의 반납이다 — LOT 조회 값은 W/O 들의 합이다(#2772). */
        const pending = pendingQtyOf(lot.fieldReturnPendingQty);
        added.push({
          ...lineOf(
            found,
            workOrderId,
            lineDefaultQtyText(
              pending,
              (found.suggestedQty as number | undefined) ?? null,
              found.returnableQty,
            ),
          ),
          fieldReturnQty: pending,
        });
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
    showAll,
    setShowAll: (next: boolean): void => {
      setShowAll(next);
      choose(null);
    },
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
