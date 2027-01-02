import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { fillAboveBarRef } from '../../patterns/fill-height';
import { FitName } from '../../patterns/fit-name';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { LoadingRows } from '../../patterns/list-loading';
import { formatPackQty } from '../../patterns/package-qty';
import { ProgressText } from '../../patterns/work-card';
import type { IssueRow } from './issue-rows';
import { GROUP_SIZE, RowGroup } from './item-table';
import type { PickingOrder } from './picking';
import { RequestInfo } from './request-info';
import '../../patterns/list-box.css';

const t = messages.materialPicking;

interface IssueTableProps {
  order: PickingOrder | null;
  rows: readonly IssueRow[];
  loading: boolean;
  currentKey: string | null;
  uomOf: (uomId: number) => string;
  onInfoClosed: () => void;
  onScan: (code: string) => void;
}

export const IssueTable = ({
  order,
  rows,
  loading,
  currentKey,
  uomOf,
  onInfoClosed,
  onScan,
}: IssueTableProps) => {
  const [term, setTerm] = useState<string | null>(null);
  const [doneOnly, setDoneOnly] = useState(false);
  const table = useRef<HTMLTableElement>(null);
  const needle = term?.trim().toLowerCase() ?? '';
  const mine = rows.reduce((sum, row) => sum + row.mine, 0);
  const listed = doneOnly ? rows.filter((row) => row.done === row.total) : rows;
  const shown = listed.filter(({ line }) =>
    [line.itemCode, line.itemName].some((value) => (value ?? '').toLowerCase().includes(needle)),
  );
  const groups = Array.from({ length: Math.ceil(shown.length / GROUP_SIZE) }, (_, index) =>
    shown.slice(index * GROUP_SIZE, (index + 1) * GROUP_SIZE),
  );
  const toTop = () => {
    const box = table.current?.parentElement;
    if (box) box.scrollTop = 0;
  };

  useEffect(toTop, [mine]);

  return (
    <section className="picking-out__section" aria-label={t.bags.legend}>
      {order === null ? null : (
        <RequestInfo
          order={order}
          materials={t.request.kinds(order.itemCount)}
          onClosed={onInfoClosed}
        />
      )}
      <p className="pick-table__title">
        <strong>
          {order?.issuedItemCount === undefined
            ? null
            : t.issueScreen.issuedKinds(order.issuedItemCount, order.itemCount)}
        </strong>
        <ItemFilterButton
          iconOnly
          term={term}
          onTerm={(next) => {
            setTerm(next);
            if (next === null) setDoneOnly(false);
            toTop();
          }}
        />
      </p>
      {term === null ? null : (
        <div className="pick-table__filter filter-box">
          <ItemSearch
            term={term}
            onTerm={(next) => {
              setTerm(next);
              toTop();
            }}
            onScan={onScan}
            autoFocus={false}
            placeholder={t.issueScreen.search}
            label={t.issueScreen.search}
          />
          <Button
            variant="outlined"
            size="md"
            className="pick-table__done-only"
            aria-pressed={doneOnly}
            onClick={() => {
              setDoneOnly(!doneOnly);
              toTop();
            }}
          >
            {t.lines.doneOnly}
          </Button>
        </div>
      )}
      {shown.length === 0 && !loading ? (
        <EmptyList
          compact
          text={
            listed.length === 0 ? t.issueScreen.noneScanned : messages.common.itemFilter.noMatch
          }
        />
      ) : null}
      <div
        className="list-box pick-table__box--fill"
        ref={fillAboveBarRef}
        hidden={shown.length === 0 && !loading}
      >
        <table ref={table} className="pick-table pick-table--items pick-table--issue">
          <thead>
            <tr>
              <th scope="col">{t.issueScreen.columns.item}</th>
              <th scope="col" className="pick-table__num">
                {t.issueScreen.columns.scanned}
              </th>
            </tr>
          </thead>
          {loading ? <LoadingRows label={t.issueScreen.loading} columns={2} rows={12} /> : null}
          {groups.map((group, index) => (
            <RowGroup
              key={index}
              size={group.length}
              first={index === 0}
              columns={2}
              pinned={false}
            >
              {() =>
                group.map(({ key, line, cart, done, total, doneQty, totalQty }) => (
                  <tr key={key} data-done={done === total} data-current={key === currentKey}>
                    <td className="pick-table__item">
                      <span className="pick-table__open">
                        <FitName
                          className="pick-table__code"
                          text={line.itemCode ?? ''}
                          min={12}
                          lines={1}
                          whole
                        />
                        <FitName
                          className="pick-table__name"
                          text={line.itemName ?? ''}
                          min={10}
                          lines={1}
                          plain
                        />
                      </span>
                    </td>
                    <td className="pick-table__num">
                      {cart === null ? (
                        <ProgressText
                          progress={{
                            done: formatPackQty(doneQty),
                            total: formatPackQty(totalQty),
                            unitName: uomOf(line.uomId),
                          }}
                        />
                      ) : (
                        <>
                          <span className="pick-table__cart">{t.cart.name(cart.number)}</span>{' '}
                          {formatPackQty(cart.qty)} <small>{uomOf(line.uomId)}</small>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              }
            </RowGroup>
          ))}
        </table>
      </div>
    </section>
  );
};
