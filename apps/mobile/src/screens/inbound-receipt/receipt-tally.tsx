import { Icon } from '@crefle/web-ui';
import type { InboundLot } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { scrollerOf } from '../../patterns/fill-height';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { matchingItemsOf } from '../../patterns/matching-items';
import { receivingOverQty } from '../../patterns/po-over';
import { useRevealedRows } from '../../patterns/reveal-rows';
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
  expectedEntry: ReactNode;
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
  onScan: (lotNo: string) => void;
}

interface TallyTableProps {
  lots: readonly InboundLot[];
  currentId: number | null;
  duplicateId: number | null;
  onOpen: (inboundLotId: number) => void;
  actionOf?: (lot: InboundLot) => ReactNode;
}

const leadingWith = (lots: readonly InboundLot[], id: number | null): readonly InboundLot[] => {
  const lead = lots.find((lot) => lot.inboundLotId === id);

  return lead === undefined ? lots : [lead, ...lots.filter((lot) => lot !== lead)];
};

const TallyTable = ({ lots, currentId, duplicateId, onOpen, actionOf }: TallyTableProps) => {
  const groups = tallyOf(lots);
  const { revealed, tailRef } = useRevealedRows(lots, '');

  return (
    <div className="list-box">
      <table
        className="receive-tally__table"
        data-actions={actionOf !== undefined}
        style={rowNumberStyle(lots.length)}
      >
        <colgroup>
          <col className="receive-tally__col-no" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="receive-tally__no">
              {t.columns.no}
            </th>
            <th scope="col">{t.columns.item}</th>
            <th scope="col" className="receive-tally__num">
              {t.columns.count}
            </th>
            <th scope="col" className="receive-tally__num">
              {t.columns.qty}
            </th>
            {actionOf === undefined ? null : <th scope="col" aria-label={r.column} />}
          </tr>
        </thead>
        {groups.flatMap((group) => {
          const rows = group.rows.filter(({ no }) => no <= revealed.length);

          return rows.length === 0
            ? []
            : [
                <tbody key={group.supplierId}>
                  <tr className="receive-tally__group">
                    <th scope="colgroup" colSpan={actionOf === undefined ? 4 : 5}>
                      {group.supplierName}
                    </th>
                  </tr>
                  {rows.map(({ no, lot }) => (
                    <tr
                      key={lot.inboundLotId}
                      data-current={lot.inboundLotId === currentId}
                      data-over={receivingOverQty(lot) > 0}
                      data-duplicate={lot.inboundLotId === duplicateId}
                    >
                      <td className="receive-tally__no">{no}</td>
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
                          <span className="receive-tally__name">{lot.itemName}</span>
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
                </tbody>,
              ];
        })}
      </table>
      {revealed.length === lots.length ? null : (
        <div ref={tailRef} className="receive-expected__tail" />
      )}
    </div>
  );
};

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
      {title} <span className="receive-tally__total">{t.total(lots.length, lotCountOf(lots))}</span>
    </h2>
    {action}
  </div>
);

export const ReceiptTally = ({
  board,
  expectedEntry,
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
  onScan,
}: ReceiptTallyProps) => {
  const lockId = useId();
  const reopenLockId = useId();
  const doneId = useId();
  const listRef = useRef<HTMLElement>(null);
  const doneBarRef = useRef<HTMLDivElement>(null);
  const donePanelRef = useRef<HTMLDivElement>(null);
  const openedByTap = useRef(false);
  const [term, setTerm] = useState<string | null>(null);
  const mine = leadingWith(board.mine, currentId ?? duplicateId);
  const others = leadingWith(board.others, currentId ?? duplicateId);
  const doneLots = leadingWith(
    board.done.map((each) => each.lot),
    duplicateId,
  );
  const found = matchingItemsOf(doneLots, term ?? '');
  const { done } = board;
  const canReopen = new Set(
    done.filter((each) => each.canReopen).map((each) => each.lot.inboundLotId),
  );

  useEffect(() => {
    if (focusKey === null) return;
    if (doneOpen) {
      listRef.current
        ?.querySelector("tr[data-current='true'], tr[data-duplicate='true']")
        ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });

      return;
    }

    const scroller = listRef.current === null ? null : scrollerOf(listRef.current);
    if (scroller !== null) scroller.scrollTop = 0;
  }, [focusKey, doneOpen]);

  const showDoneFromTop = (): void => {
    const bar = doneBarRef.current;
    const panel = donePanelRef.current;
    const scroller = bar === null ? null : scrollerOf(bar);
    if (bar === null || panel === null || scroller === null) return;

    scroller.scrollTop +=
      panel.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top -
      bar.getBoundingClientRect().height;
  };

  useEffect(() => {
    if (doneOpen && openedByTap.current) showDoneFromTop();
    openedByTap.current = false;
  }, [doneOpen]);

  useEffect(() => {
    if (term !== null) showDoneFromTop();
  }, [term]);

  const marks = { currentId, duplicateId, onOpen };

  const openPanel = (
    <div className="receive-tally__panel">
      {mine.length === 0 ? null : (
        <section className="receive-tally__part" aria-label={t.here}>
          <Head
            title={t.here}
            lots={mine}
            action={
              <>
                {expectedEntry}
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
              </>
            }
          />
          {closeLock === null ? null : (
            <p id={lockId} className="receive-tally__lock">
              {closeLock}
            </p>
          )}
          <TallyTable lots={mine} {...marks} />
        </section>
      )}
      {others.length === 0 ? null : (
        <section className="receive-tally__part" aria-label={t.elsewhere}>
          <Head
            title={t.elsewhere}
            lots={others}
            action={mine.length === 0 ? expectedEntry : null}
          />
          <TallyTable lots={others} {...marks} />
        </section>
      )}
      {mine.length + others.length > 0 ? null : (
        <div className="receive-tally__none">
          {unsettled ? null : done.length === 0 ? (
            <EmptyList compact text={t.empty} />
          ) : (
            <EmptyList slim text={t.emptyOpen} />
          )}
          {expectedEntry}
        </div>
      )}
    </div>
  );

  const donePanel = (
    <div ref={donePanelRef} id={doneId} className="receive-tally__panel receive-tally__panel--done">
      {reopenLock === null || canReopen.size === 0 ? null : (
        <p id={reopenLockId} className="receive-tally__lock">
          {reopenLock}
        </p>
      )}
      {found.length === 0 ? (
        <EmptyList slim text={messages.common.itemFilter.noMatch} />
      ) : (
        <TallyTable
          lots={found}
          actionOf={(lot) =>
            canReopen.has(lot.inboundLotId) ? (
              <button
                type="button"
                className="receive-tally__reopen"
                aria-label={r.label(lot.itemCode, lot.itemName)}
                aria-describedby={reopenLock === null ? undefined : reopenLockId}
                disabled={reopenLock !== null}
                onClick={() => {
                  onReopen(lot);
                }}
              >
                <Icon name="close" size={14} />
              </button>
            ) : null
          }
          {...marks}
        />
      )}
    </div>
  );

  return (
    <section ref={listRef} className="receive-tally" aria-label={t.label}>
      {openPanel}
      {done.length === 0 ? null : (
        <>
          <div ref={doneBarRef} className="receive-tally__done-bar">
            <div className="receive-tally__done-title">
              <button
                type="button"
                className="receive-tally__done"
                aria-expanded={doneOpen}
                aria-controls={doneOpen ? doneId : undefined}
                onClick={() => {
                  setTerm(null);
                  openedByTap.current = !doneOpen;
                  onDoneOpen(!doneOpen);
                }}
              >
                <span>
                  {t.done}{' '}
                  <span className="receive-tally__total">
                    {t.total(done.length, lotCountOf(done.map((each) => each.lot)))}
                  </span>
                </span>
                <Icon name={doneOpen ? 'expand_less' : 'expand_more'} size={20} />
              </button>
              {doneOpen ? <ItemFilterButton term={term} onTerm={setTerm} /> : null}
            </div>
            {doneOpen && term !== null ? (
              <ItemSearch term={term} onTerm={setTerm} onScan={onScan} />
            ) : null}
          </div>
          {doneOpen ? donePanel : null}
        </>
      )}
    </section>
  );
};
