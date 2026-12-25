import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import { FitName } from '../../patterns/fit-name';
import { rowNumberStyle } from '../../patterns/row-number';
import { differsFromExpected, INSPECTION_PENDING, qtyProblemOf, type DraftLine } from './receipt';
import '../../patterns/list-box.css';

const t = messages.productReceipt;
const required = messages.common.required;

export const qtyFieldId = (key: string): string => `product-receipt-qty-${key}`;

export interface ReceiptLinesProps {
  lines: readonly DraftLine[];
  itemOf: (line: DraftLine) => { itemCode: string; itemName: string };
  lotNoOf: (line: DraftLine) => string;
  statusOf: (line: DraftLine) => string | undefined;
  nameOf: (line: DraftLine) => string;
  currentKey: string | null;
  duplicateKey: string | null;
  focusKey: number;
  onQty: (key: string, value: string) => void;
  onKeypad: (key: string) => void;
  onOpen: (key: string) => void;
}

export const ReceiptLines = ({
  lines,
  itemOf,
  lotNoOf,
  statusOf,
  nameOf,
  currentKey,
  duplicateKey,
  focusKey,
  onQty,
  onKeypad,
  onOpen,
}: ReceiptLinesProps) => {
  const tableRef = useRef<HTMLTableElement>(null);

  useEffect(() => {
    tableRef.current
      ?.querySelector("tr[data-current='true'], tr[data-duplicate='true']")
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [focusKey]);

  return (
    <div className="list-box">
      <table ref={tableRef} className="receipt-lines__table" style={rowNumberStyle(lines.length)}>
        <colgroup>
          <col className="receipt-lines__col-no" />
          <col />
          <col className="receipt-lines__col-qty" />
        </colgroup>
        <tbody>
          {lines.map((line, index) => {
            const item = itemOf(line);
            const problem = qtyProblemOf(line);
            const lotNo = lotNoOf(line);

            return (
              <tr
                key={line.key}
                data-current={line.key === currentKey}
                data-duplicate={line.key === duplicateKey}
              >
                <td className="receipt-lines__no">{index + 1}</td>
                <td className="receipt-lines__item">
                  <button
                    type="button"
                    className="receipt-lines__open"
                    aria-label={t.tally.open(item.itemCode, lotNo)}
                    onClick={() => {
                      onOpen(line.key);
                    }}
                  >
                    <span className="receipt-lines__code">{item.itemCode}</span>
                    <FitName
                      className="receipt-lines__name"
                      text={item.itemName}
                      min={7}
                      lines={1}
                      whole
                    />
                    <span data-full-lot={lotNo} className="receipt-lines__lot">{lotNo}</span>
                  </button>
                  {problem === null ? null : (
                    <p className="receipt-lines__note receipt-lines__note--error" role="alert">
                      {t.contents.problem[problem]}
                    </p>
                  )}
                  {differsFromExpected(line) ? (
                    <p className="receipt-lines__note">{t.contents.differsReceivable}</p>
                  ) : null}
                  {statusOf(line) === INSPECTION_PENDING ? (
                    <p className="receipt-lines__note">{t.notReleased}</p>
                  ) : null}
                </td>
                <td className="receipt-lines__qty">
                  <label className="receipt-lines__field">
                    <input
                      id={qtyFieldId(line.key)}
                      aria-label={required(t.contents.qtyLabel(nameOf(line)))}
                      aria-invalid={problem === null ? undefined : true}
                      inputMode="none"
                      autoComplete="off"
                      value={line.qty}
                      onFocus={() => {
                        onKeypad(line.key);
                      }}
                      onChange={(event) => {
                        onQty(line.key, event.target.value);
                      }}
                    />
                  </label>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
