import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import {
  PuButton,
  PuChip,
  PuDialog,
  PuNote,
  PuPager,
  puCx,
  useFitCount,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import {
  SEARCH_PAGE_SIZE,
  qtyWithUom,
  orderSearchRows,
  toSearchRow,
  type SearchRowView,
} from './model';
import { useShipmentRequestSearch } from './queries';

const t = messages.popShipmentComplete.search;

export interface SearchDialogProps {
  onClose: () => void;
  onPick: (code: string) => void;
}

const blockerText = (row: SearchRowView): string =>
  row.blockerSummary
    .map(({ code, count }) =>
      code === 'PICKING_SHORT' && row.noPickedLot ? t.noPickedLot : t.blockerCount[code](count),
    )
    .join(', ');

const useRequestList = (q: string, readyOnly: boolean) => {
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLUListElement>(null);
  const size = useFitCount(listRef, { fallback: 3, max: SEARCH_PAGE_SIZE });
  const search = useShipmentRequestSearch({ q, readyOnly, page, size }, true);
  const rows = orderSearchRows((search.data?.items ?? []).map(toSearchRow));
  const total = search.data?.page.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / Math.max(1, search.data?.page.size ?? size)));

  useEffect(() => {
    if (search.data !== undefined && page > pages) setPage(pages);
  }, [search.data, page, pages]);

  return { page, setPage, listRef, search, rows, total, pages, isPaged: pages > 1 };
};

type RequestList = ReturnType<typeof useRequestList>;

const RequestRows = ({
  list,
  readyOnly,
  onPick,
}: {
  list: RequestList;
  readyOnly: boolean;
  onPick: (code: string) => void;
}) => {
  const { search, rows, listRef } = list;

  return search.isError ? (
    <PuNote
      tone="bad"
      action={
        <PuButton size="sm" onClick={() => void search.refetch()}>
          {t.retry}
        </PuButton>
      }
    >
      {t.failed}
    </PuNote>
  ) : search.data === undefined ? (
    <PuNote>{t.loading}</PuNote>
  ) : rows.length === 0 ? (
    <div className="psc-search-empty" role="status">
      <b>{t.empty}</b>
      <span>{readyOnly ? t.emptyHintFiltered : t.emptyHint}</span>
    </div>
  ) : (
    <ul ref={listRef} className="pu-list pu-fit psc-search-list" aria-label={t.caption}>
      {rows.map((row) => (
        <li key={row.shipmentRequestId}>
          <button
            type="button"
            className="pu-item"
            aria-label={t.select(row.shipmentRequestNo)}
            onClick={() => onPick(row.code)}
          >
            <span className="pu-item-top">
              <span className="no">{row.shipmentRequestNo}</span>
              <span className="chips">
                <PuChip tone={row.ready ? 'ok' : 'bad'}>{row.ready ? t.ready : t.blocked}</PuChip>
              </span>
            </span>
            <span className="pu-item-sub">
              {row.customerName !== '' && (
                <span>
                  {t.customer} <b>{row.customerName}</b>
                </span>
              )}
              <span>
                {t.shipDate} <b>{row.requestedShipDate}</b>
              </span>
              {row.firstItem !== null && (
                <span>
                  {t.items}{' '}
                  <b>{t.itemsValue(row.firstItem.code, row.firstItem.name, row.moreItems)}</b>
                </span>
              )}
              <span>
                {t.summary}{' '}
                <b>
                  {t.summaryValue(
                    row.lineCount,
                    row.lotCount,
                    qtyWithUom(row.picked, row.uom),
                    qtyWithUom(row.target, row.uom),
                  )}
                </b>
              </span>
              {!row.ready && (
                <span className="psc-search-blocked">
                  {t.blockedWhy} <b>{blockerText(row)}</b>
                </span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
};

const RequestPager = ({ list }: { list: RequestList }) => (
  <PuPager
    total={list.search.data === undefined ? null : list.total}
    page={Math.min(Math.max(1, list.search.data?.page.page ?? list.page), list.pages)}
    pages={list.pages}
    label={t.pageNav}
    onPage={list.setPage}
  />
);

export const WaitingRequests = ({ onPick }: { onPick: (code: string) => void }) => {
  const list = useRequestList('', false);

  return (
    <section
      className={puCx('psc-search psc-waiting', list.isPaged && 'is-paged')}
      aria-label={t.waitingTitle}
    >
      <h2 className="psc-waiting-title">{t.waitingTitle}</h2>
      <RequestRows list={list} readyOnly={false} onPick={onPick} />
      <RequestPager list={list} />
    </section>
  );
};

export const SearchDialog = ({ onClose, onPick }: SearchDialogProps) => {
  const [q, setQ] = useState('');
  const [readyOnly, setReadyOnly] = useState(true);
  const list = useRequestList(q, readyOnly);
  const { setPage, isPaged } = list;

  return (
    <PuDialog
      title={t.title}
      wide
      onClose={onClose}
      footer={<PuButton onClick={onClose}>{t.close}</PuButton>}
    >
      <div className={puCx('psc-search', isPaged && 'is-paged')}>
        <PuSearchBox
          label={t.queryLabel}
          heading={t.queryHeading}
          value={q}
          onChange={(value) => {
            setPage(1);
            setQ(value);
          }}
        />
        <label className="pu-check">
          <input
            type="checkbox"
            checked={readyOnly}
            onChange={(event) => {
              setPage(1);
              setReadyOnly(event.target.checked);
            }}
          />
          {t.readyOnly}
        </label>
        <RequestRows list={list} readyOnly={readyOnly} onPick={onPick} />
        <RequestPager list={list} />
      </div>
    </PuDialog>
  );
};
