import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { FitName } from '../../patterns/fit-name';
import { formatPackQty } from '../../patterns/package-qty';
import { rowNumberStyle } from '../../patterns/row-number';
import { lotTailOf } from './transfer-tally';
import { shippedQtyOf, type StockTransferLine } from './transfer';
import '../../patterns/list-box.css';

const t = messages.stockTransfer;

interface ArriveLotsProps {
  lines: readonly StockTransferLine[];
  itemOf: (line: StockTransferLine) => { itemCode: string; itemName: string };
  lotNoOf: (line: StockTransferLine) => string | null;
  uomOf: (uomId: number) => string;
  checked: ReadonlySet<number>;
  qty?: {
    edits: ReadonlyMap<number, string>;
    invalid: (line: StockTransferLine) => boolean;
    onEdit: (line: StockTransferLine, value: string) => void;
    onKeypad: (line: StockTransferLine) => void;
  };
}

export const arriveQtyFieldId = (stockTransferLineId: number): string =>
  `stock-transfer-arrive-qty-${String(stockTransferLineId)}`;

export const ArriveLots = ({ lines, itemOf, lotNoOf, uomOf, checked, qty }: ArriveLotsProps) => (
  <section className="transfer-tally" aria-label={t.arrive.lots}>
    <h2 className="transfer-tally__title">
      {t.arrive.lots}{' '}
      <span className="transfer-tally__total">
        {t.arrive.checkedOf(lines.filter((line) => checked.has(line.lotId)).length, lines.length)}
      </span>
    </h2>
    <div className="list-box">
      <table className="transfer-tally__table" style={rowNumberStyle(lines.length)}>
        <colgroup>
          <col className="transfer-tally__col-no" />
          <col />
          <col className="transfer-tally__col-qty" />
        </colgroup>
        <tbody>
          {[...lines]
            .sort((a, b) => a.lineNo - b.lineNo)
            .map((line, index) => {
              const item = itemOf(line);
              const lotNo = lotNoOf(line);

              return (
                <tr
                  key={line.stockTransferLineId}
                  data-checked={checked.has(line.lotId) ? 'true' : undefined}
                >
                  <td className="transfer-tally__no">
                    {checked.has(line.lotId) ? (
                      <>
                        <Icon name="check" size={18} />
                        <span className="transfer-tally__hidden">{t.arrive.checked}</span>
                      </>
                    ) : (
                      index + 1
                    )}
                  </td>
                  <td className="transfer-tally__item transfer-tally__item--static">
                    <span className="transfer-tally__code">
                      <span className="transfer-tally__code-text">{item.itemCode}</span>
                      {lotNo === null ? null : (
                        <span data-full-lot={lotNo} className="transfer-tally__lot">
                          {lotTailOf(lotNo)}
                        </span>
                      )}
                    </span>
                    <FitName
                      className="transfer-tally__name"
                      text={item.itemName}
                      min={7}
                      lines={1}
                      whole
                    />
                  </td>
                  {qty === undefined || !checked.has(line.lotId) ? (
                    <td className="transfer-tally__num">
                      {formatPackQty(shippedQtyOf(line))}
                      <small>{uomOf(line.uomId)}</small>
                    </td>
                  ) : (
                    <td className="transfer-tally__qty">
                      <label className="transfer-tally__field">
                        <input
                          id={arriveQtyFieldId(line.stockTransferLineId)}
                          aria-label={t.arrive.editQty(
                            lotNo === null ? item.itemCode : `${item.itemCode} ${lotTailOf(lotNo)}`,
                          )}
                          aria-invalid={qty.invalid(line) ? true : undefined}
                          inputMode="none"
                          autoComplete="off"
                          value={
                            qty.edits.get(line.stockTransferLineId) ?? String(shippedQtyOf(line))
                          }
                          onFocus={() => {
                            qty.onKeypad(line);
                          }}
                          onClick={() => {
                            qty.onKeypad(line);
                          }}
                          onChange={(event) => {
                            qty.onEdit(line, event.target.value);
                          }}
                        />
                        <small>{uomOf(line.uomId)}</small>
                      </label>
                    </td>
                  )}
                </tr>
              );
            })}
        </tbody>
      </table>
    </div>
  </section>
);
