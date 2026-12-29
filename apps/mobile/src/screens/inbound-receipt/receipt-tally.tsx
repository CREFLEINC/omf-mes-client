import { Icon } from '@crefle/web-ui';
import type { InboundLot } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, type ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { DateTimeLines } from '../../patterns/date-time-lines';
import { FitName } from '../../patterns/fit-name';
import { receivingOverQty } from '../../patterns/po-over';
import { rowNumberStyle } from '../../patterns/row-number';
import { lotCountOf, type Board } from './board';
import { qtyNumber } from './lot-format';
import { tallyOf } from './receipt';
import '../../patterns/list-box.css';

const t = messages.inboundReceipt.tally;
const c = messages.inboundReceipt.close;
const r = messages.inboundReceipt.reopen;

export interface ReceiptTallyProps {
  board: Board;
  doneOpen: boolean;
  onDoneOpen: (open: boolean) => void;
  currentId: number | null;
  duplicateId: number | null;
  focusKey: string | null;
  unsettled: boolean;
  onOpen: (inboundLotId: number) => void;
  closeLock: string | null;
  closing: boolean;
  onCloseAll: () => void;
  reopenLock: string | null;
  onReopen: (lot: InboundLot) => void;
}

interface TallyTableProps {
  lots: readonly InboundLot[];
  whenLabel: string;
  whenOf: (lot: InboundLot) => string | null;
  currentId: number | null;
  duplicateId: number | null;
  onOpen: (inboundLotId: number) => void;
  actionOf?: (lot: InboundLot) => ReactNode;
}

const TallyTable = ({
  lots,
  whenLabel,
  whenOf,
  currentId,
  duplicateId,
  onOpen,
  actionOf,
}: TallyTableProps) => (
  <div className="list-box">
    <table
      className="receive-tally__table"
      data-actions={actionOf !== undefined}
      style={rowNumberStyle(lots.length)}
    >
      <colgroup>
        <col className="receive-tally__col-no" />
        <col className="receive-tally__col-when" />
        <col />
        <col className="receive-tally__col-count" />
        <col className="receive-tally__col-qty" />
        {actionOf === undefined ? null : <col className="receive-tally__col-action" />}
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="receive-tally__no">
            {t.columns.no}
          </th>
          <th scope="col">{whenLabel}</th>
          <th scope="col">{t.columns.item}</th>
          <th scope="col" className="receive-tally__num">
            {t.columns.count}
          </th>
          <th scope="col" className="receive-tally__num">
            {t.columns.qty}
          </th>
          {actionOf === undefined ? null : <th scope="col">{r.column}</th>}
        </tr>
      </thead>
      {tallyOf(lots).map((group) => (
        <tbody key={group.supplierId}>
          <tr className="receive-tally__group">
            <th scope="colgroup" colSpan={actionOf === undefined ? 5 : 6}>
              {group.supplierName}
            </th>
          </tr>
          {group.rows.map(({ no, lot }) => (
            <tr
              key={lot.inboundLotId}
              data-current={lot.inboundLotId === currentId}
              data-over={receivingOverQty(lot) > 0}
              data-duplicate={lot.inboundLotId === duplicateId}
            >
              <td className="receive-tally__no">{no}</td>
              <td className="receive-tally__when">
                <DateTimeLines iso={whenOf(lot)} />
              </td>
              <td className="receive-tally__item">
                <button
                  type="button"
                  className="receive-tally__open"
                  aria-label={t.open(lot.itemCode, lot.itemName)}
                  onClick={() => {
                    onOpen(lot.inboundLotId);
                  }}
                >
                  <span className="receive-tally__code">
                    {lot.itemCode}
                    {receivingOverQty(lot) > 0 ? (
                      <span className="receive-tally__over">
                        {t.over(qtyNumber(receivingOverQty(lot)))}
                      </span>
                    ) : null}
                  </span>
                  <FitName
                    className="receive-tally__name"
                    text={lot.itemName}
                    min={7}
                    lines={1}
                    whole
                  />
                </button>
              </td>
              <td className="receive-tally__num receive-tally__count">{lot.lotCount}</td>
              <td className="receive-tally__num">
                {qtyNumber(lot.receivedQty)}
                <small>{lot.uomCode}</small>
              </td>
              {actionOf === undefined ? null : (
                <td className="receive-tally__action">{actionOf(lot)}</td>
              )}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  </div>
);

const Head = ({
  title,
  lots,
  action,
}: {
  title: string;
  lots: readonly InboundLot[];
  action?: ReactNode;
}) => (
  <div className="receive-tally__head">
    <h2 className="receive-tally__title">
      {title} <span className="receive-tally__total">{t.total(lotCountOf(lots))}</span>
    </h2>
    {action}
  </div>
);

export const ReceiptTally = ({
  board,
  doneOpen,
  onDoneOpen,
  currentId,
  duplicateId,
  focusKey,
  unsettled,
  onOpen,
  closeLock,
  closing,
  onCloseAll,
  reopenLock,
  onReopen,
}: ReceiptTallyProps) => {
  const lockId = useId();
  const reopenLockId = useId();
  const doneId = useId();
  const listRef = useRef<HTMLElement>(null);
  const { mine, others, done } = board;
  const canReopen = new Set(
    done.filter((each) => each.canReopen).map((each) => each.lot.inboundLotId),
  );

  useEffect(() => {
    if (focusKey === null) return;
    listRef.current
      ?.querySelector("tr[data-current='true'], tr[data-duplicate='true']")
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [focusKey, doneOpen]);

  const marks = { currentId, duplicateId, onOpen };

  const openPanel = (
    <div className="receive-tally__panel">
      {mine.length === 0 ? null : (
        <section className="receive-tally__part" aria-label={t.here}>
          <Head
            title={t.here}
            lots={mine}
            action={
              <Button
                variant="outlined"
                size="sm"
                className="receive-tally__close"
                aria-label={c.all(mine.length, lotCountOf(mine))}
                aria-describedby={closeLock === null ? undefined : lockId}
                disabled={closeLock !== null || closing}
                loading={closing}
                onClick={onCloseAll}
              >
                {c.allShort}
              </Button>
            }
          />
          {closeLock === null ? null : (
            <p id={lockId} className="receive-tally__lock">
              {closeLock}
            </p>
          )}
          <TallyTable
            lots={mine}
            whenLabel={t.columns.scannedAt}
            whenOf={(lot) => lot.firstRegisteredAt}
            {...marks}
          />
        </section>
      )}
      {others.length === 0 ? null : (
        <section className="receive-tally__part" aria-label={t.elsewhere}>
          <Head title={t.elsewhere} lots={others} />
          <TallyTable
            lots={others}
            whenLabel={t.columns.scannedAt}
            whenOf={(lot) => lot.firstRegisteredAt}
            {...marks}
          />
        </section>
      )}
      {mine.length + others.length > 0 || unsettled ? null : (
        <p className="receive-tally__empty">{done.length === 0 ? t.empty : t.emptyOpen}</p>
      )}
    </div>
  );

  const donePanel = (
    <div id={doneId} className="receive-tally__panel">
      {reopenLock === null || canReopen.size === 0 ? null : (
        <p id={reopenLockId} className="receive-tally__lock">
          {reopenLock}
        </p>
      )}
      <TallyTable
        lots={done.map((each) => each.lot)}
        whenLabel={t.columns.closedAt}
        whenOf={(lot) => lot.receivedClosedAt}
        actionOf={(lot) =>
          canReopen.has(lot.inboundLotId) ? (
            <Button
              variant="outlined"
              size="sm"
              aria-label={r.label(lot.itemCode, lot.itemName)}
              aria-describedby={reopenLock === null ? undefined : reopenLockId}
              disabled={reopenLock !== null}
              onClick={() => {
                onReopen(lot);
              }}
            >
              {r.button}
            </Button>
          ) : null
        }
        {...marks}
      />
    </div>
  );

  return (
    <section ref={listRef} className="receive-tally" aria-label={t.label}>
      {openPanel}
      {done.length === 0 ? null : (
        <>
          <button
            type="button"
            className="receive-tally__done"
            aria-expanded={doneOpen}
            aria-controls={doneOpen ? doneId : undefined}
            onClick={() => {
              onDoneOpen(!doneOpen);
            }}
          >
            <span>
              {t.done}{' '}
              <span className="receive-tally__total">
                {t.total(lotCountOf(done.map((each) => each.lot)))}
              </span>
            </span>
            <Icon name={doneOpen ? 'expand_less' : 'expand_more'} size={20} />
          </button>
          {doneOpen ? donePanel : null}
        </>
      )}
    </section>
  );
};
