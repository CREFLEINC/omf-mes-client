import { isForbidden } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { LotUnit, useLotUnits } from '../../patterns/lot-unit';
import { localName } from '../../patterns/master-name';
import { formatBaseQty, isCountUom, parseQtyInput } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  PuButton,
  PuChip,
  PuDialog,
  PuEmpty,
  PuField,
  PuInput,
  PuKeypad,
  PuNote,
  puPadInputProps,
  type PuKey,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { toApiError } from '../../patterns/request';
import {
  lineDefaultQtyText,
  lineOf,
  pendingQtyOf,
  qtyHintOf,
  typeQtyKey,
  type ReturnLine,
} from './lines';
import {
  useReturnLookup,
  useReturnWorkOrderLots,
  useReturnWorkOrders,
  type ReturnWorkOrder,
  type ReturnWorkOrderLot,
} from './queries';
import { returnReasonOf } from './reason';

const words = () => messages.materialReturn;

export const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

export const initialLotId = (lots: readonly ReturnWorkOrderLot[]): number | null => {
  if (lots.length === 1) return lots[0]?.lotId ?? null;
  const unprinted = lots.filter((lot) => lot.labelUnprinted);
  const items = new Set(unprinted.map((lot) => lot.item.itemId));

  return unprinted.length === 1 && items.size === 1 ? (unprinted[0]?.lotId ?? null) : null;
};

const materialOf = ({ returnableMaterial: material }: ReturnWorkOrder): string =>
  words().findByWo.withOthers(
    `${material.item.itemCode} ${material.item.itemName}`,
    material.otherItemCount,
  );

export const processOf = (workOrder: ReturnWorkOrder): string =>
  [
    localName(workOrder.processName, workOrder.processNameVi),
    localName(workOrder.lineName, workOrder.lineNameVi),
  ]
    .filter((part) => part !== null && part !== undefined && part !== '')
    .join(' · ');

type QtyProblem = 'range' | 'integer' | null;

const defaultQtyOf = (lot: ReturnWorkOrderLot | undefined): string =>
  lot === undefined
    ? ''
    : lineDefaultQtyText(
        pendingQtyOf(lot.fieldReturnPendingQty),
        (lot.suggestedQty as number | undefined) ?? null,
        lot.returnableQty,
      );

const qtyProblemOf = (text: string, lot: ReturnWorkOrderLot | null): QtyProblem => {
  const qty = parseQtyInput(text);
  if (qty === null || lot === null) return null;
  if (isCountUom(lot.uom.uomCode) && !Number.isInteger(qty)) return 'integer';
  if (!(qty > 0) || qty > lot.returnableQty) return 'range';

  return null;
};

export const FindByWorkOrderDialog = ({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (line: ReturnLine) => void;
}) => {
  const t = words().findByWo;
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<ReturnWorkOrder | null>(null);
  const [lotId, setLotId] = useState<number | null>(null);
  const [autoLotId, setAutoLotId] = useState<number | null>(null);
  const [qtyText, setQtyText] = useState('');
  const [qtyFresh, setQtyFresh] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  /** 예외용 — 생산 POP 반납이 없는 LOT 도 본다(#2798). 창을 열 때마다 꺼짐. */
  const [showAll, setShowAll] = useState(false);

  const workOrders = useReturnWorkOrders(query, picked === null, null, undefined, showAll);
  const lots = useReturnWorkOrderLots(picked?.workOrderId ?? null, showAll);
  const lookup = useReturnLookup();

  const lotList = lots.data ?? [];
  const lot = lotList.find((each) => each.lotId === lotId) ?? null;
  const qty = parseQtyInput(qtyText);
  const qtyProblem = qtyProblemOf(qtyText, lot);
  const canAdd = lot !== null && qty !== null && qtyProblem === null && !lookup.isPending;

  if (picked !== null && lots.data !== undefined && autoLotId === null && lotId === null) {
    const initial = initialLotId(lots.data);
    if (initial !== null) {
      setAutoLotId(initial);
      setLotId(initial);
      setQtyText(defaultQtyOf(lots.data.find((each) => each.lotId === initial)));
      setQtyFresh(true);
    }
  }

  const pickWorkOrder = (workOrder: ReturnWorkOrder): void => {
    setPicked(workOrder);
    setLotId(null);
    setAutoLotId(null);
    setQtyText('');
    setAddError(null);
  };

  const backToWorkOrders = (): void => {
    setPicked(null);
    setLotId(null);
    setAutoLotId(null);
    setQtyText('');
    setAddError(null);
  };

  const add = (): void => {
    if (!canAdd || picked === null) return;
    setAddError(null);
    lookup.mutate(lot.lotNo, {
      onSuccess: (found) => {
        onAdd({
          ...lineOf(found, picked.workOrderId, qtyText),
          /* 라벨 수량은 이 W/O 몫의 반납이다 — LOT 조회 값은 W/O 들의 합이다(#2772). */
          fieldReturnQty: pendingQtyOf(lot.fieldReturnPendingQty),
        });
      },
      onError: (cause) => {
        const error = toApiError(cause);
        setAddError(
          isForbidden(error)
            ? words().pop.forbidden
            : (returnReasonOf(error, () => lot.uom.uomCode) ?? t.loadFailed),
        );
      },
    });
  };

  const decimal = lot === null ? true : !isCountUom(lot.uom.uomCode);
  const pressQtyKey = (key: PuKey): void => {
    setQtyText((current) => typeQtyKey(current, key, { decimal, fresh: qtyFresh }));
    setQtyFresh(false);
    setAddError(null);
  };
  const clearQty = (): void => {
    setQtyText('');
    setQtyFresh(false);
  };

  return (
    <PuDialog
      wide
      title={t.title}
      onClose={onClose}
      footer={
        <>
          <PuButton onClick={onClose}>{t.close}</PuButton>
          {picked === null ? null : (
            <PuButton variant="primary" icon="plus" disabled={!canAdd} onClick={add}>
              {t.add}
            </PuButton>
          )}
        </>
      }
    >
      <ol className="pmr-steps" aria-label={t.title}>
        <li className={picked === null ? 'is-on' : 'is-done'}>{t.steps.workOrder}</li>
        <li className={picked !== null && lot === null ? 'is-on' : lot !== null ? 'is-done' : ''}>
          {t.steps.lot}
        </li>
        <li className={lot !== null ? 'is-on' : ''}>{t.steps.qty}</li>
      </ol>

      {picked === null ? (
        <WorkOrderStep
          query={query}
          onQuery={setQuery}
          showAll={showAll}
          onShowAll={setShowAll}
          isLoading={workOrders.isPending}
          isError={workOrders.isError}
          isForbidden={workOrders.isError && isForbidden(toApiError(workOrders.error))}
          items={workOrders.data?.items ?? []}
          onPick={pickWorkOrder}
        />
      ) : (
        <div className="pmr-wo-lots">
          <div className="pmr-wo-head">
            <span>
              <b className="pu-mono">{picked.workOrderNo}</b>
              {processOf(picked) === '' ? null : ` · ${processOf(picked)}`}
            </span>
            {picked.finalized ? <PuChip tone="warn">{t.finalized}</PuChip> : null}
            <PuButton size="sm" variant="ghost" onClick={backToWorkOrders}>
              {t.back}
            </PuButton>
          </div>
          {picked.finalized ? <PuNote>{t.finalizedNote}</PuNote> : null}
          {lots.isPending ? (
            <PuNote live>{t.loading}</PuNote>
          ) : lots.isError ? (
            <PuNote tone="bad">
              {isForbidden(toApiError(lots.error)) ? words().pop.forbidden : t.loadFailed}
            </PuNote>
          ) : lotList.length === 0 ? (
            <PuEmpty icon="box" title={t.emptyLots} />
          ) : (
            <div className={lot === null ? 'pmr-wo-pick' : 'pmr-wo-pick has-qty'}>
              <LotTable
                lots={lotList}
                selected={lotId}
                autoLotId={autoLotId}
                onPick={(next) => {
                  setLotId(next);
                  setQtyText(defaultQtyOf(lotList.find((each) => each.lotId === next)));
                  setQtyFresh(true);
                  setAddError(null);
                }}
              />
              {lot === null ? null : (
                <div className="pmr-wo-qty">
                  <PuField label={t.qty} required>
                    <div className="pu-row">
                      <PuInput
                        value={qtyText}
                        aria-label={t.qty}
                        numeric
                        target
                        need={qtyText === ''}
                        {...puPadInputProps({
                          onKey: pressQtyKey,
                          onClearAll: clearQty,
                          disabled: lookup.isPending,
                        })}
                      />
                      <span className="pu-unit">{lot.uom.uomCode}</span>
                    </div>
                  </PuField>
                  <span className="pmr-hint">
                    {qtyHintOf(
                      (lot.suggestedQty as number | undefined) ?? null,
                      lot.returnableQty,
                      lot.uom.uomCode,
                      pendingQtyOf(lot.fieldReturnPendingQty),
                    )}
                  </span>
                  {qtyProblem === null ? null : (
                    <PuNote tone="bad">
                      {qtyProblem === 'integer'
                        ? words().pop.qtyInteger
                        : words().pop.qtyOver(formatBaseQty(lot.returnableQty, lot.uom.uomCode))}
                    </PuNote>
                  )}
                  {addError === null ? <span className="pmr-hint">{t.addHint}</span> : null}
                  {addError === null ? null : <PuNote tone="bad">{addError}</PuNote>}
                  <div className="pmr-wo-keypad">
                    <PuKeypad
                      targetLabel={t.qty}
                      showTarget={false}
                      decimal={decimal}
                      disabled={lookup.isPending}
                      onKey={pressQtyKey}
                      onClearAll={clearQty}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </PuDialog>
  );
};

const WorkOrderStep = ({
  query,
  onQuery,
  showAll,
  onShowAll,
  isLoading,
  isError,
  isForbidden: forbidden,
  items,
  onPick,
}: {
  query: string;
  onQuery: (value: string) => void;
  showAll: boolean;
  onShowAll: (next: boolean) => void;
  isLoading: boolean;
  isError: boolean;
  isForbidden: boolean;
  items: readonly ReturnWorkOrder[];
  onPick: (workOrder: ReturnWorkOrder) => void;
}) => {
  const t = words().findByWo;

  return (
    <div className="pmr-wo-list">
      <PuSearchBox value={query} onChange={onQuery} label={t.search} />
      <ShowAllToggle showAll={showAll} onShowAll={onShowAll} />
      <span className="pmr-hint">{showAll ? t.recent : t.recentFieldReturn}</span>
      {isLoading ? (
        <PuNote live>{t.loading}</PuNote>
      ) : isError ? (
        <PuNote tone="bad">{forbidden ? words().pop.forbidden : t.loadFailed}</PuNote>
      ) : items.length === 0 ? (
        <PuEmpty
          icon="search"
          title={
            query.trim() !== ''
              ? showAll
                ? t.emptySearch(query.trim())
                : t.emptySearchFieldReturn(query.trim())
              : showAll
                ? t.emptyWorkOrders
                : t.emptyFieldReturn
          }
        />
      ) : (
        <ul className="pmr-wo-items" aria-label={t.recent}>
          {items.map((workOrder) => (
            <li key={workOrder.workOrderId}>
              <button
                type="button"
                className="pmr-wo-item"
                onClick={() => {
                  onPick(workOrder);
                }}
              >
                <span className="pmr-wo-main">
                  <b className="pu-mono">{workOrder.workOrderNo}</b>
                  {workOrder.unprintedLotCount > 0 ? (
                    <PuChip tone="info">{t.unprinted(workOrder.unprintedLotCount)}</PuChip>
                  ) : null}
                  {workOrder.finalized ? <PuChip tone="warn">{t.finalized}</PuChip> : null}
                </span>
                <span className="pmr-wo-sub">
                  {t.workOrderLine(
                    materialOf(workOrder),
                    processOf(workOrder) === '' ? '-' : processOf(workOrder),
                    shortAt(workOrder.lastIssuedAt),
                  )}
                </span>
                <span className="pmr-wo-choose">{t.choose}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const LotTable = ({
  lots,
  selected,
  autoLotId,
  onPick,
}: {
  lots: readonly ReturnWorkOrderLot[];
  selected: number | null;
  autoLotId: number | null;
  onPick: (lotId: number) => void;
}) => {
  const t = words().findByWo;
  const unitOf = useLotUnits(lots.map((lot) => ({ lotNo: lot.lotNo, itemId: lot.item.itemId })));

  return (
    <div className="pu-table-wrap" role="group" aria-label={t.lotTable.label}>
      <table className="pu-table">
        <thead>
          <tr>
            <th>{t.lotTable.item}</th>
            <th>{t.lotTable.lotNo}</th>
            <th className="fit">{t.lotTable.issued}</th>
            <th className="num fit">{t.lotTable.returnable}</th>
          </tr>
        </thead>
        <tbody>
          {lots.map((lot) => (
            <tr
              key={lot.lotId}
              className={lot.lotId === selected ? 'is-pick is-selected' : 'is-pick'}
              aria-selected={lot.lotId === selected}
              onClick={() => {
                onPick(lot.lotId);
              }}
            >
              <td className="pmr-two" title={`${lot.item.itemCode} ${lot.item.itemName}`}>
                <b className="pu-mono">{lot.item.itemCode}</b>
                <span className="pmr-sub">{lot.item.itemName}</span>
              </td>
              <td className="pmr-lotcol">
                <span className="pu-mono pmr-lotno">
                  {lot.lotNo}
                  <LotUnit unit={unitOf({ lotNo: lot.lotNo, itemId: lot.item.itemId })} />
                </span>
                {lot.labelUnprinted ? <PuChip tone="info">{t.labelUnprinted}</PuChip> : null}
                {lot.lotId === autoLotId ? <PuChip tone="ok">{t.autoPicked}</PuChip> : null}
              </td>
              <td className="fit">
                {shortAt(lot.issuedAt)}
                <span className="pmr-sub">{formatBaseQty(lot.issueQty, lot.uom.uomCode)}</span>
              </td>
              <td className="num fit">
                <button
                  type="button"
                  className="pmr-row-pick"
                  aria-label={`${t.pickedLot} ${lot.lotNo}`}
                  aria-pressed={lot.lotId === selected}
                  onClick={(event) => {
                    event.stopPropagation();
                    onPick(lot.lotId);
                  }}
                >
                  {formatBaseQty(lot.returnableQty, lot.uom.uomCode)}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/** 「생산 반납 없는 LOT 보기」 — 기본은 생산 POP 반납 미입고만(#2798 · 사용자 결정 2026-12-25). */
export const ShowAllToggle = ({
  showAll,
  onShowAll,
  className,
}: {
  showAll: boolean;
  onShowAll: (next: boolean) => void;
  className?: string;
}) => (
  <PuButton
    size="sm"
    variant={showAll ? 'primary' : 'default'}
    {...(showAll ? { icon: 'check' as const } : {})}
    className={className}
    aria-pressed={showAll}
    onClick={() => {
      onShowAll(!showAll);
    }}
  >
    {words().findByWo.showAll}
  </PuButton>
);
