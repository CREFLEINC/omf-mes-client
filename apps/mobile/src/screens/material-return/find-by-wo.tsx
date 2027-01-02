import { AlertBanner, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { useBackStep } from '../../patterns/back-step';
import { FitName } from '../../patterns/fit-name';
import { ListLoading } from '../../patterns/list-loading';
import { useLotUnits, withLotUnit } from '../../patterns/lot-unit';
import { plantShortDateTime } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { fieldReturnQtyOf, lookupMessageOf, lotOf, qtyText, type ReturnLot } from './return';
import {
  useReturnLookup,
  useReturnWorkOrderLots,
  useReturnWorkOrders,
  type ReturnWorkOrder,
  type ReturnWorkOrderLot,
} from './queries';
import '../../patterns/filter-box.css';
import '../../patterns/list-box.css';

const t = messages.materialReturn;

export const initialLotId = (lots: readonly ReturnWorkOrderLot[]): number | null => {
  if (lots.length === 1) return lots[0]?.lotId ?? null;
  const unprinted = lots.filter((lot) => lot.labelUnprinted);
  const items = new Set(unprinted.map((lot) => lot.item.itemId));

  return unprinted.length === 1 && items.size === 1 ? (unprinted[0]?.lotId ?? null) : null;
};

const itemLine = (workOrder: ReturnWorkOrder): string =>
  t.findByWo.workOrderLine(
    t.findByWo.withOthers(
      workOrder.returnableMaterial.item.itemCode,
      workOrder.returnableMaterial.otherItemCount,
    ),
    workOrder.processName ?? '-',
    plantShortDateTime(workOrder.lastIssuedAt),
  );

const leftTextOf = (lot: ReturnWorkOrderLot): string => {
  const fieldReturnQty = fieldReturnQtyOf(lot);
  if (fieldReturnQty !== null) return t.pda.fieldReturnOf(qtyText(fieldReturnQty, lot.uom.uomCode));

  return (lot.suggestedQty as number | undefined) === undefined
    ? t.pda.returnableOf(qtyText(lot.returnableQty, lot.uom.uomCode))
    : t.pda.leftOf(qtyText(lot.suggestedQty, lot.uom.uomCode));
};

export const FindByWorkOrder = ({
  onPick,
  onClose,
}: {
  onPick: (lot: ReturnLot) => void;
  onClose: () => void;
}) => {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<ReturnWorkOrder | null>(null);
  const [lotId, setLotId] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const workOrders = useReturnWorkOrders(query);
  const lots = useReturnWorkOrderLots(picked?.workOrderId ?? null);
  const lookup = useReturnLookup();

  const lotList = lots.data ?? [];
  const unitOf = useLotUnits(lotList.map((lot) => ({ lotNo: lot.lotNo, itemId: lot.item.itemId })));
  const autoLotId = lots.data === undefined ? null : initialLotId(lots.data);
  const chosenId = touched ? lotId : autoLotId;
  const chosen = lotList.find((lot) => lot.lotId === chosenId) ?? null;

  const backToList = (): void => {
    setPicked(null);
    setLotId(null);
    setTouched(false);
    setError(null);
  };

  useBackStep(picked !== null, backToList);
  useBackStep(picked === null, onClose);

  const next = (): void => {
    if (chosen === null || picked === null) return;
    setError(null);
    lookup.mutate(chosen.lotNo, {
      onSuccess: (found) => {
        onPick(lotOf(found, { workOrderId: picked.workOrderId, lot: chosen }));
      },
      onError: (cause) => {
        setError(lookupMessageOf(toApiError(cause)) ?? t.findByWo.loadFailed);
      },
    });
  };

  return (
    <div className="mreturn__find">
      <h2 className="mreturn__find-title">{t.findByWo.title}</h2>
      {picked === null ? (
        <>
          <TextField
            label={t.findByWo.search}
            type="search"
            size="xl"
            containerClassName="filter-box"
            fullWidth
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
          {workOrders.isPending ? <ListLoading label={t.findByWo.loading} /> : null}
          {workOrders.isError ? (
            <AlertBanner variant="error" title={t.findByWo.loadFailed} />
          ) : null}
          {workOrders.data !== undefined && workOrders.data.items.length === 0 ? (
            <p className="mreturn__note">
              {query.trim() === ''
                ? t.findByWo.emptyWorkOrders
                : t.findByWo.emptySearch(query.trim())}
            </p>
          ) : null}
          <ul className="list-box list-box--rows" aria-label={t.findByWo.recent}>
            {(workOrders.data?.items ?? []).map((workOrder) => (
              <li key={workOrder.workOrderId}>
                <button
                  type="button"
                  className="mreturn__wo"
                  onClick={() => {
                    setPicked(workOrder);
                  }}
                >
                  <span className="mreturn__wo-head">
                    <span className="mreturn__wo-no">{workOrder.workOrderNo}</span>
                    {workOrder.unprintedLotCount > 0 ? (
                      <span className="mreturn__chip mreturn__chip--info">
                        {t.findByWo.unprintedShort(workOrder.unprintedLotCount)}
                      </span>
                    ) : null}
                    {workOrder.finalized ? (
                      <span className="mreturn__chip mreturn__chip--warn">
                        {t.findByWo.finalized}
                      </span>
                    ) : null}
                  </span>
                  <span className="mreturn__sub">{itemLine(workOrder)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="mreturn__wo-picked">
            <span className="mreturn__wo-no">{picked.workOrderNo}</span>
            {picked.finalized ? (
              <span className="mreturn__chip mreturn__chip--warn">{t.findByWo.finalized}</span>
            ) : null}
          </p>
          {picked.finalized ? (
            <AlertBanner variant="info" title={t.findByWo.finalizedNote} />
          ) : null}
          {lots.isPending ? <ListLoading label={t.findByWo.loading} /> : null}
          {lots.isError ? <AlertBanner variant="error" title={t.findByWo.loadFailed} /> : null}
          {lots.data !== undefined && lotList.length === 0 ? (
            <p className="mreturn__note">{t.findByWo.emptyLots}</p>
          ) : null}
          <ul className="list-box list-box--rows" aria-label={t.findByWo.lotTable.label}>
            {lotList.map((lot) => (
              <li key={lot.lotId}>
                <button
                  type="button"
                  className={lot.lotId === chosenId ? 'mreturn__wo is-picked' : 'mreturn__wo'}
                  aria-pressed={lot.lotId === chosenId}
                  onClick={() => {
                    setTouched(true);
                    setLotId(lot.lotId);
                  }}
                >
                  <span className="mreturn__wo-head">
                    <b className="mreturn__code">{lot.item.itemCode}</b>
                    {lot.labelUnprinted ? (
                      <span className="mreturn__chip mreturn__chip--info">
                        {t.findByWo.labelUnprinted}
                      </span>
                    ) : null}
                    {lot.lotId === autoLotId ? (
                      <span className="mreturn__chip mreturn__chip--ok">
                        {t.findByWo.autoPicked}
                      </span>
                    ) : null}
                  </span>
                  <FitName
                    className="mreturn__lotno"
                    lotNo={lot.lotNo}
                    text={withLotUnit(
                      lot.lotNo,
                      unitOf({ lotNo: lot.lotNo, itemId: lot.item.itemId }),
                    )}
                    min={9}
                    lines={1}
                    whole
                    plain
                  />
                  <span className="mreturn__sub">
                    {`${t.findByWo.lotTable.issued} ${plantShortDateTime(lot.issuedAt)} · ${qtyText(lot.issueQty, lot.uom.uomCode)}`}
                  </span>
                  <span className="mreturn__sub">{leftTextOf(lot)}</span>
                </button>
              </li>
            ))}
          </ul>
          {error === null ? null : <AlertBanner variant="error" title={error} />}
        </>
      )}
      <BottomActionBar
        {...(picked === null
          ? {}
          : {
              primary: {
                label: t.findByWo.next,
                onClick: next,
                disabled: chosen === null,
                busy: lookup.isPending,
              },
            })}
        secondary={
          picked === null
            ? { label: t.findByWo.close, onClick: onClose }
            : { label: t.findByWo.back, onClick: backToList }
        }
      />
    </div>
  );
};
