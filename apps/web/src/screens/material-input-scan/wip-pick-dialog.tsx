import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { ListOrderSeg, type ListOrder } from '../../patterns/pop-list-order';
import { PuButton, PuDialog, PuEmpty, PuNote } from '../../patterns/pop-uniform';
import { noWorkOrder } from '../../patterns/wip-candidate-work-order';
import { useWipCandidates, type WipCandidateSort } from './queries';

const t = messages.materialInputScan.wipPick;

const QTY_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

const SORT_OF: Record<ListOrder, WipCandidateSort> = { newest: 'desc', oldest: 'asc' };

export interface PickedLot {
  lotNo: string;
  inProcessQty: number | null;
}

interface PickRow {
  lotId: number;
  lotNo: string;
  producedOn: string;
  workOrderNo: string | undefined;
  planNo: string | undefined;
  remainingQty: number;
  uomCode: string;
  inProcessQty: number | null;
}

export interface WipPickDialogProps {
  workOrderId: number;
  itemLabel: string;
  operationLabel: string | null;
  onPick: (picked: PickedLot) => void;
  onClose: () => void;
}

export const WipPickDialog = ({
  workOrderId,
  itemLabel,
  operationLabel,
  onPick,
  onClose,
}: WipPickDialogProps) => {
  const [order, setOrder] = useState<ListOrder>('newest');
  const [producedOn, setProducedOn] = useState<string | null>(null);
  const listId = useId();
  const [isPicked, setIsPicked] = useState(false);
  const candidates = useWipCandidates(workOrderId, SORT_OF[order], producedOn, true);
  const inProcessItems = candidates.data?.inProcessItems ?? [];
  const items: PickRow[] = [
    ...(candidates.data?.items ?? []).map((item) => ({
      lotId: item.lotId,
      lotNo: item.lotNo,
      producedOn: item.producedOn,
      workOrderNo: item.workOrderNo,
      planNo: item.productionPlanNo,
      remainingQty: item.remainingQty,
      uomCode: item.uomCode,
      inProcessQty: null,
    })),
    ...inProcessItems.map((item) => ({
      lotId: item.lotId,
      lotNo: item.lotNo,
      producedOn: item.producedOn,
      workOrderNo: item.workOrderNo,
      planNo: undefined,
      remainingQty: item.remainingQty,
      uomCode: item.uomCode,
      inProcessQty: item.remainingQty,
    })),
  ];
  const inProcessCodes = [...new Set(inProcessItems.map((item) => item.itemCode))].join(', ');
  const isTruncated =
    candidates.data?.truncated === true || candidates.data?.inProcessTruncated === true;

  return (
    <PuDialog title={t.title} wide closeInHead onClose={onClose}>
      <div className="mi-wip-pick">
        {operationLabel !== null && (
          <p className="mi-wip-pick-scope">{t.scope(itemLabel, operationLabel)}</p>
        )}
        {inProcessCodes !== '' && (
          <p className="mi-wip-pick-scope">{t.inProcessScope(inProcessCodes)}</p>
        )}
        <div className="mi-wip-pick-ctl">
          <ListOrderSeg value={order} onChange={setOrder} />
          <span className="mi-wip-pick-day">
            <span>{t.producedOn}</span>
            <DatePicker
              clearable
              size="md"
              aria-label={t.producedOn}
              placeholder={t.producedOnAll}
              value={producedOn}
              onChange={(value) => {
                setProducedOn(value);
              }}
            />
          </span>
          {candidates.data !== undefined && (
            <span className="mi-wip-pick-count" aria-live="polite">
              {t.count(items.length)}
            </span>
          )}
        </div>

        {candidates.isPending ? (
          <p role="status" className="pu-dialog-text">
            {t.loading}
          </p>
        ) : candidates.isError ? (
          <PuNote
            tone="bad"
            action={
              <PuButton size="sm" onClick={() => void candidates.refetch()}>
                {messages.common.retry}
              </PuButton>
            }
          >
            {t.loadFailed}
          </PuNote>
        ) : items.length === 0 ? (
          <PuEmpty
            title={t.emptyTitle}
            hint={producedOn === null ? undefined : t.emptyDayHint(producedOn)}
          />
        ) : (
          <>
            <div className="mi-wip-pick-head" aria-hidden="true">
              <span>{t.columns.lotNo}</span>
              <span>{t.columns.producedOn}</span>
              <span>{t.columns.workOrder}</span>
              <span className="n">{t.columns.remaining}</span>
            </div>
            <ul className="mi-wip-pick-rows" id={listId} aria-label={t.title}>
              {items.map((item) => {
                const remaining = `${QTY_FORMAT.format(item.remainingQty)} ${item.uomCode}`;

                return (
                  <li key={item.lotId}>
                    <button
                      type="button"
                      className="pu-item mi-wip-pick-row"
                      disabled={isPicked}
                      aria-label={t.rowLabel(item.lotNo, remaining)}
                      onClick={() => {
                        setIsPicked(true);
                        onPick({ lotNo: item.lotNo, inProcessQty: item.inProcessQty });
                      }}
                    >
                      <b className="mi-wip-pick-lot">{item.lotNo}</b>
                      <span>{item.producedOn}</span>
                      <span className="mi-wip-pick-wo">
                        <b>{noWorkOrder(item.workOrderNo)}</b>
                        {item.planNo !== undefined && <small>{item.planNo}</small>}
                      </span>
                      <b className="n">{remaining}</b>
                    </button>
                  </li>
                );
              })}
            </ul>
            {isTruncated && <PuNote>{t.truncated}</PuNote>}
          </>
        )}
      </div>
    </PuDialog>
  );
};
