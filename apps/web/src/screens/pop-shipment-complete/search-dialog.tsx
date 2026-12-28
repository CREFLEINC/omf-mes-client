import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import {
  PuButton,
  PuChip,
  PuDialog,
  PuEmpty,
  PuIcon,
  PuNote,
  PuScrollList,
  PuTickOption,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { qtyWithUom, type SearchRowView } from './model';
import { useShipmentRequestSearch } from './queries';

const t = messages.popShipmentComplete.search;

export interface SearchDialogProps {
  onClose: () => void;
  onPick: (code: string) => void;
}

export const blockerText = (row: SearchRowView): string =>
  row.blockerSummary
    .map(({ code, count }) =>
      code === 'PICKING_SHORT' && row.noPickedLot ? t.noPickedLot : t.blockerCount[code](count),
    )
    .join(', ');

const RequestRow = ({ row, onPick }: { row: SearchRowView; onPick: (code: string) => void }) => (
  <button
    type="button"
    className="pu-item psc-request"
    aria-label={t.select(row.shipmentRequestNo)}
    onClick={() => onPick(row.code)}
  >
    <span className="cell">
      <b>{row.customerName === '' ? row.shipmentRequestNo : row.customerName}</b>
      <span className="sub">
        {row.customerName !== '' && <span>{row.shipmentRequestNo}</span>}
        <span>{t.shipDate(row.requestedShipDate)}</span>
      </span>
    </span>
    <span className="cell">
      {row.firstItem !== null && (
        <>
          <b>{t.itemsValue(row.firstItem.name, row.moreItems)}</b>
          <span className="sub">
            <span>{row.firstItem.code}</span>
          </span>
        </>
      )}
    </span>
    <span className="cell">
      <b>{t.qtyValue(qtyWithUom(row.picked, row.uom), qtyWithUom(row.target, row.uom))}</b>
      <span className="sub">
        <span>{t.summaryValue(row.lineCount, row.lotCount)}</span>
      </span>
    </span>
    <span className="cell psc-request-state">
      <PuChip tone={row.ready ? 'ok' : 'bad'}>{row.ready ? t.ready : t.blocked}</PuChip>
      {!row.ready && <span className="why">{blockerText(row)}</span>}
    </span>
    <PuIcon name="chevr" />
  </button>
);

const RequestRows = ({
  q,
  readyOnly,
  heading,
  onPick,
}: {
  q: string;
  readyOnly: boolean;
  heading?: ReactNode;
  onPick: (code: string) => void;
}) => {
  const search = useShipmentRequestSearch({ q, readyOnly });

  const failed = search.isError ? (
    <PuNote
      tone="bad"
      action={
        <PuButton
          size="sm"
          onClick={() =>
            void (search.isFetchNextPageError ? search.fetchNextPage() : search.refetch())
          }
        >
          {t.retry}
        </PuButton>
      }
    >
      {t.failed}
    </PuNote>
  ) : null;

  if (search.data === undefined)
    return (
      <>
        {heading}
        {failed ?? <PuNote>{t.loading}</PuNote>}
      </>
    );

  if (search.data.rows.length === 0 && failed === null)
    return (
      <>
        {heading}
        <PuEmpty
          icon="list"
          title={t.empty}
          {...(readyOnly ? { hint: t.emptyHintFiltered } : q === '' ? {} : { hint: t.emptyHint })}
        />
      </>
    );

  return (
    <>
      {failed}
      <PuScrollList
        key={`${q}|${String(readyOnly)}`}
        label={t.caption}
        heading={heading}
        total={search.data.total}
        onNearEnd={() => {
          if (search.hasNextPage && !search.isFetching && !search.isError)
            void search.fetchNextPage();
        }}
      >
        <ul className="pu-list psc-requests" aria-label={t.caption}>
          {search.data.rows.map((row) => (
            <li key={row.shipmentRequestId} data-scroll-row={row.shipmentRequestId}>
              <RequestRow row={row} onPick={onPick} />
            </li>
          ))}
        </ul>
      </PuScrollList>
    </>
  );
};

export const WaitingRequests = ({ onPick }: { onPick: (code: string) => void }) => (
  <section className="psc-waiting" aria-label={t.waitingTitle}>
    <RequestRows q="" readyOnly={false} heading={<h2>{t.waitingTitle}</h2>} onPick={onPick} />
  </section>
);

export const SearchDialog = ({ onClose, onPick }: SearchDialogProps) => {
  const [q, setQ] = useState('');
  const [readyOnly, setReadyOnly] = useState(true);

  return (
    <PuDialog
      title={t.title}
      wide
      onClose={onClose}
      footer={<PuButton onClick={onClose}>{t.close}</PuButton>}
    >
      <div className="pu-wh psc-search">
        <div className="psc-search-filter">
          <PuSearchBox label={t.queryLabel} heading={t.queryHeading} value={q} onChange={setQ} />
          <PuTickOption
            checked={readyOnly}
            onToggle={() => {
              setReadyOnly((value) => !value);
            }}
          >
            {t.readyOnly}
          </PuTickOption>
        </div>
        <RequestRows q={q.trim()} readyOnly={readyOnly} onPick={onPick} />
      </div>
    </PuDialog>
  );
};
