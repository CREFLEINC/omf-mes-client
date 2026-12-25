import { Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef } from 'react';

import { Button } from '../../patterns/button';
import { DateTimeLines } from '../../patterns/date-time-lines';
import { receivingOverQty } from '../../patterns/po-over';
import { rowNumberStyle } from '../../patterns/row-number';

import { qtyNumber } from './lot-format';
import type { TallyGroup, TallyTab } from './receipt';
import { FitName } from '../../patterns/fit-name';
import '../../patterns/list-box.css';

const t = messages.inboundReceipt.tally;
const c = messages.inboundReceipt.close;

export interface ReceiptTallyProps {
  date: string;
  open: readonly TallyGroup[];
  done: readonly TallyGroup[];
  tab: TallyTab;
  onTab: (tab: TallyTab) => void;
  currentId: number | null;
  duplicateId: number | null;
  focusKey: string | null;
  onOpen: (inboundLotId: number) => void;
  closeLock: string | null;
  closing: boolean;
  onCloseAll: () => void;
}

export const tallyDateText = (date: string): string => date.slice(2).replaceAll('-', '.');

const rowsOf = (groups: readonly TallyGroup[]): number =>
  groups.reduce((sum, group) => sum + group.rows.length, 0);
const lotsOf = (groups: readonly TallyGroup[]): number =>
  groups.reduce(
    (sum, group) => sum + group.rows.reduce((inner, row) => inner + row.detail.lotCount, 0),
    0,
  );

export const ReceiptTally = ({
  date,
  open,
  done,
  tab,
  onTab,
  currentId,
  duplicateId,
  focusKey,
  onOpen,
  closeLock,
  closing,
  onCloseAll,
}: ReceiptTallyProps) => {
  const lockId = useId();
  const tableRef = useRef<HTMLTableElement>(null);

  useEffect(() => {
    if (focusKey === null) return;
    tableRef.current
      ?.querySelector("tr[data-current='true'], tr[data-duplicate='true']")
      ?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [focusKey, tab]);

  const panelOf = (kind: TallyTab) => {
    const groups = kind === 'open' ? open : done;
    const items = rowsOf(groups);
    const lots = lotsOf(groups);
    const canClose = kind === 'open' && items > 0;

    return (
      <div className="receive-tally__panel">
        <div className="receive-tally__head">
          <h2 className="receive-tally__title">
            {tallyDateText(date)} <span className="receive-tally__total">{t.total(lots)}</span>
          </h2>
          {canClose ? (
            <Button
              variant="outlined"
              size="sm"
              className="receive-tally__close"
              aria-label={c.all(items, lots)}
              aria-describedby={closeLock === null ? undefined : lockId}
              disabled={closeLock !== null || closing}
              loading={closing}
              onClick={onCloseAll}
            >
              {c.allShort}
            </Button>
          ) : null}
        </div>
        {!canClose || closeLock === null ? null : (
          <p id={lockId} className="receive-tally__lock">
            {closeLock}
          </p>
        )}
        {items === 0 ? (
          <p className="receive-tally__empty">
            {kind === 'done' ? t.emptyDone : done.length === 0 ? t.empty : t.emptyOpen}
          </p>
        ) : (
          <div className="list-box">
            <table ref={tableRef} className="receive-tally__table" style={rowNumberStyle(items)}>
              <colgroup>
                <col className="receive-tally__col-no" />
                <col className="receive-tally__col-when" />
                <col />
                <col className="receive-tally__col-count" />
                <col className="receive-tally__col-qty" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="receive-tally__no">
                    {t.columns.no}
                  </th>
                  <th scope="col">{kind === 'open' ? t.columns.scannedAt : t.columns.closedAt}</th>
                  <th scope="col">{t.columns.item}</th>
                  <th scope="col" className="receive-tally__num">
                    {t.columns.count}
                  </th>
                  <th scope="col" className="receive-tally__num">
                    {t.columns.qty}
                  </th>
                </tr>
              </thead>
              {groups.map((group) => (
                <tbody key={group.supplierId}>
                  <tr className="receive-tally__group">
                    <th scope="colgroup" colSpan={5}>
                      {group.supplierName}
                    </th>
                  </tr>
                  {group.rows.map(({ no, detail }) => (
                    <tr
                      key={detail.inboundLotId}
                      data-current={detail.inboundLotId === currentId}
                      data-duplicate={detail.inboundLotId === duplicateId}
                    >
                      <td className="receive-tally__no">{no}</td>
                      <td className="receive-tally__when">
                        <DateTimeLines
                          iso={kind === 'open' ? detail.firstRegisteredAt : detail.receivedClosedAt}
                        />
                      </td>
                      <td className="receive-tally__item">
                        <button
                          type="button"
                          className="receive-tally__open"
                          aria-label={t.open(detail.itemCode, detail.itemName)}
                          onClick={() => {
                            onOpen(detail.inboundLotId);
                          }}
                        >
                          <span className="receive-tally__code">
                            {detail.itemCode}
                            {receivingOverQty(detail) > 0 ? (
                              <span className="receive-tally__over">
                                {t.over(qtyNumber(receivingOverQty(detail)))}
                              </span>
                            ) : null}
                          </span>
                          <FitName
                            className="receive-tally__name"
                            text={detail.itemName}
                            min={7}
                            lines={1}
                            whole
                          />
                        </button>
                      </td>
                      <td className="receive-tally__num receive-tally__count">{detail.lotCount}</td>
                      <td className="receive-tally__num">
                        {qtyNumber(detail.receivedQty)}
                        <small>{detail.uomCode}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="receive-tally" aria-label={t.title(tallyDateText(date))}>
      <Tabs
        aria-label={t.tabs.label}
        value={tab}
        onChange={(value) => {
          onTab(value === 'done' ? 'done' : 'open');
        }}
        items={[
          { value: 'open', label: t.tabs.open, content: tab === 'open' ? panelOf('open') : null },
          { value: 'done', label: t.tabs.done, content: tab === 'done' ? panelOf('done') : null },
        ]}
      />
    </section>
  );
};
