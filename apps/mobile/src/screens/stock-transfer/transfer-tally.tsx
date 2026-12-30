import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import { EmptyList } from '../../patterns/empty-list';
import { tallyQtyText } from '../../patterns/tally-qty';
import { rowNumberStyle } from '../../patterns/row-number';
import { qtyProblemOf, type DraftLine } from './transfer';
import '../../patterns/list-box.css';

const t = messages.stockTransfer;

export const qtyFieldId = (key: number): string => `stock-transfer-qty-${String(key)}`;

export const lotTailOf = (lotNo: string): string => lotNo.split(/[|-]/u).at(-1) ?? lotNo;

export interface TransferTallyProps {
  lines: readonly DraftLine[];
  itemOf: (line: DraftLine) => { itemCode: string; itemName: string };
  uomOf: (uomId: number) => string;
  nameOf: (line: DraftLine) => string;
  currentLotId: number | null;
  duplicateLotId: number | null;
  focusKey: number;
  onQty: (lotId: number, value: string) => void;
  onKeypad: (lotId: number) => void;
  onOpen: (lotId: number) => void;
  title?: string;
  qtyLabel?: (name: string) => string;
  place?: { label: string; of: (line: DraftLine) => string };
  empty?: string;
  editingLotId?: number;
  onSelect?: (lotId: number) => void;
}

export const TransferTally = ({
  lines,
  itemOf,
  uomOf,
  nameOf,
  currentLotId,
  duplicateLotId,
  focusKey,
  onQty,
  onKeypad,
  onOpen,
  title = t.tally.title,
  qtyLabel = t.from.qtyLabel,
  place,
  empty,
  editingLotId,
  onSelect,
}: TransferTallyProps) => {
  const tableRef = useRef<HTMLTableElement>(null);

  useEffect(() => {
    tableRef.current
      ?.querySelector("tr[data-current='true'], tr[data-duplicate='true']")
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [focusKey]);

  return (
    <section
      className={place === undefined ? 'transfer-tally' : 'transfer-tally transfer-tally--place'}
      aria-label={title}
    >
      <h2 className="transfer-tally__title">
        {title} <span className="transfer-tally__total">{t.tally.total(lines.length)}</span>
      </h2>
      {lines.length === 0 && empty !== undefined ? (
        <EmptyList compact icon="barcode_scanner" text={empty} />
      ) : (
        <div className="list-box">
          <table
            ref={tableRef}
            className="transfer-tally__table"
            style={rowNumberStyle(lines.length)}
          >
            <colgroup>
              <col className="transfer-tally__col-no" />
              <col />
              {place === undefined ? null : <col className="transfer-tally__col-place" />}
              <col className="transfer-tally__col-qty" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="transfer-tally__no">
                  {t.tally.columns.no}
                </th>
                <th scope="col">{t.tally.columns.item}</th>
                {place === undefined ? null : <th scope="col">{place.label}</th>}
                <th scope="col" className="transfer-tally__num">
                  {t.tally.columns.qty}
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => {
                const item = itemOf(line);
                const problem = qtyProblemOf(line);

                return (
                  <tr
                    key={line.lotId}
                    data-current={line.lotId === currentLotId}
                    data-duplicate={line.lotId === duplicateLotId}
                  >
                    <td className="transfer-tally__no">{index + 1}</td>
                    <td className="transfer-tally__item">
                      <button
                        type="button"
                        className={
                          onSelect === undefined
                            ? 'transfer-tally__open transfer-tally__open--line'
                            : 'tally-item'
                        }
                        aria-label={t.tally.open(item.itemCode, line.lotNo)}
                        onClick={() => {
                          onOpen(line.lotId);
                        }}
                      >
                        <span className="transfer-tally__code">{item.itemCode}</span>
                        <span className="transfer-tally__name">{item.itemName}</span>
                      </button>
                      {problem === null || line.lotId === editingLotId ? null : (
                        <p className="transfer-tally__problem" role="alert">
                          {problem === 'overStock'
                            ? t.from.problem.overStock(String(line.onHandQty))
                            : t.from.problem[problem]}
                        </p>
                      )}
                    </td>
                    {place === undefined ? null : (
                      <td className="transfer-tally__place">{place.of(line)}</td>
                    )}
                    <td className="transfer-tally__qty">
                      {onSelect !== undefined ? (
                        <button
                          type="button"
                          className="tally-qty"
                          aria-label={t.tally.editQty(nameOf(line), line.qty)}
                          onClick={() => {
                            onSelect(line.lotId);
                          }}
                        >
                          {tallyQtyText(line.qty)} <small>{uomOf(line.uomId)}</small>
                        </button>
                      ) : (
                        <label className="transfer-tally__field">
                          <input
                            id={qtyFieldId(line.lotId)}
                            aria-label={qtyLabel(nameOf(line))}
                            aria-invalid={problem === null ? undefined : true}
                            inputMode="none"
                            autoComplete="off"
                            value={line.qty}
                            onFocus={() => {
                              onKeypad(line.lotId);
                            }}
                            onClick={() => {
                              onKeypad(line.lotId);
                            }}
                            onChange={(event) => {
                              onQty(line.lotId, event.target.value);
                            }}
                          />
                          <small>{uomOf(line.uomId)}</small>
                        </label>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
