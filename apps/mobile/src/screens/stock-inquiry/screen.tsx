import { AlertBanner, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { memo, useCallback, useDeferredValue, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { ListLoading, LoadingRows } from '../../patterns/list-loading';
import { StickyListHead } from '../../patterns/sticky-list-head';
import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useListScroll } from '../../patterns/list-scroll';
import { useLoadFailure } from '../../patterns/load-failure';
import { useUomCodes } from '../../patterns/masters';
import { toApiError } from '../../patterns/request';
import { rowNumberStyle } from '../../patterns/row-number';
import { signal } from '../../patterns/scan-feedback';
import { Steady } from '../../patterns/steady';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { useScanField } from '../../patterns/use-scan-field';
import { useTerminalWarehouse } from '../putaway/queries';
import { forgetCode, useCodeLookup, type CodeQuery, type OpenedItem } from './code-lookup';
import { itemStocksOf, matchesStock, type ItemStock } from './item-stocks';
import { LocationStock } from './location-stock';
import { useLotPlace } from './lot-place/use-lot-place';
import { HoldBar } from './lot-place/hold-bar';
import { HoldPanel } from './lot-place/hold-panel';
import { FailureNotice, LotPlaceView } from './lot-place/view';
import { byPlace, ItemName, LotTable, PlaceName, qtyText } from './lot-table';
import { OtherWarehouses } from './other-warehouses';
import { useItemBalances, useLotBalances, usePlaceBalances, type Balance } from './queries';
import { StockCard } from './stock-card';
import './screen.css';
import '../../patterns/filter-box.css';
import '../../patterns/line-field.css';
import '../../patterns/list-box.css';

const t = messages.stockInquiry;

const QtyCell = ({ qty, uom }: { qty: number; uom: string }) => (
  <td className="stock-table__num">
    <span>{qtyText(qty)}</span>
    <small>{uom}</small>
  </td>
);

const NO_STOCKS: ItemStock[] = [];

const ItemTable = memo(function ItemTable({
  rows,
  loading,
  uom,
  onOpen,
}: {
  rows: ItemStock[];
  loading: boolean;
  uom: (uomId: number) => string;
  onOpen: (balance: Balance) => void;
}) {
  return (
    <div className="list-box">
      <table className="stock-table stock-table--items" style={rowNumberStyle(rows.length)}>
        <colgroup>
          <col className="stock-table__col-no" />
          <col />
          <col className="stock-table__col-place" />
          <col className="stock-table__col-qty" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="stock-table__no">
              {t.items.columns.no}
            </th>
            <th scope="col">{t.items.columns.item}</th>
            <th scope="col">{t.items.columns.location}</th>
            <th scope="col" className="stock-table__num">
              {t.items.columns.qty}
            </th>
          </tr>
        </thead>
        {loading ? <LoadingRows label={t.items.loading} columns={4} rows={12} /> : null}
        {rows.map(({ key, item, places }, index) => {
          const [first, ...rest] = places;
          const split = rest.length > 0;

          return (
            <tbody key={key}>
              <tr>
                <td rowSpan={split ? places.length + 1 : 1} className="stock-table__no">
                  {index + 1}
                </td>
                <td rowSpan={split ? places.length + 1 : 1} className="stock-table__item">
                  <button
                    type="button"
                    className="stock-table__open"
                    aria-label={t.items.open(
                      `${item.itemCode ?? ''} ${item.itemName ?? ''}`.trim(),
                    )}
                    onClick={() => {
                      onOpen(item);
                    }}
                  >
                    <FitName
                      className="stock-table__code"
                      text={item.itemCode ?? ''}
                      min={11}
                      lines={1}
                      plain
                    />
                    <ItemName name={item.itemName ?? ''} />
                    {item.inTransitQty ? (
                      <span className="stock-table__sum">
                        {t.items.inTransit(
                          `${qtyText(item.inTransitQty)} ${uom(item.uomId)}`.trim(),
                        )}
                      </span>
                    ) : null}
                  </button>
                </td>
                <td className="stock-table__place">
                  {first === undefined ? t.items.noPlace : <PlaceName balance={first.place} />}
                </td>
                <QtyCell
                  qty={first !== undefined && split ? first.onHandQty : item.onHandQty}
                  uom={uom(item.uomId)}
                />
              </tr>
              {rest.map((each) => (
                <tr key={each.key}>
                  <td className="stock-table__place">
                    <PlaceName balance={each.place} />
                  </td>
                  <QtyCell qty={each.onHandQty} uom={uom(item.uomId)} />
                </tr>
              ))}
              {split ? (
                <tr className="stock-table__total">
                  <td className="stock-table__place">{t.items.total}</td>
                  <QtyCell qty={item.onHandQty} uom={uom(item.uomId)} />
                </tr>
              ) : null}
            </tbody>
          );
        })}
      </table>
    </div>
  );
});

const WarehouseLots = ({
  title,
  lots,
  uom,
  highlightLotId,
  noneText,
}: {
  title: string;
  lots: UseQueryResult<Balance[]>;
  uom: (uomId: number) => string;
  highlightLotId: number | null;
  noneText: string | null;
}) => {
  const failureText = useLoadFailure();
  const rows = [...(lots.data ?? [])].filter((row) => row.onHandQty !== 0).sort(byPlace);

  if (lots.isSuccess && rows.length === 0 && noneText === null) return null;

  return (
    <section className="stock-inquiry__section" aria-label={title}>
      <h2 className="stock-inquiry__title">
        {title}
        {rows.length === 0 ? null : <span className="stock-inquiry__count">{rows.length}</span>}
      </h2>
      {lots.isPending ? <ListLoading label={t.lots.loading} /> : null}
      {lots.isError ? (
        <FailureBanner variant="error" title={failureText(lots.error, t.lots.loadFailed)} />
      ) : null}
      {lots.isSuccess && rows.length === 0 ? <AlertBanner variant="info" title={noneText} /> : null}
      {rows.length === 0 ? null : (
        <LotTable rows={rows} uom={uom} highlightLotId={highlightLotId} />
      )}
    </section>
  );
};

export const StockInquiryScreen = () => {
  useScreenTitle(t.title);

  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const failureText = useLoadFailure();
  const warehouse = useTerminalWarehouse();
  const warehouseId = warehouse?.warehouseId ?? null;
  const items = useItemBalances(warehouseId);
  const places = usePlaceBalances(warehouseId);
  const loaded = items.isSuccess && !places.isPending;

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<OpenedItem | null>(null);
  const [lookup, setLookup] = useState<CodeQuery | null>(null);
  const [seq, setSeq] = useState(0);
  const [holding, setHolding] = useState(false);
  const code = useCodeLookup(lookup);
  const found = lookup === null ? undefined : code.data;
  const uoms = useUomCodes(warehouseId !== null || found?.kind === 'location');
  const uomCodes = uoms.data;
  const uom = useCallback((uomId: number): string => uomCodes?.get(uomId) ?? '', [uomCodes]);
  const place = useLotPlace(found?.kind === 'other' ? lookup : null);
  const foundItem = found?.kind === 'item' ? found.item : null;
  const opened =
    selected ?? items.data?.find((row) => row.itemId === foundItem?.itemId) ?? foundItem;
  const lots = useLotBalances(warehouseId, opened?.itemId ?? place.found?.itemId ?? null);
  const missed = lookup !== null && place.notFound ? lookup : null;
  const finding = lookup !== null && (code.isPending || (place.pending && place.failure === null));
  const showsList = opened === null && (lookup === null || missed !== null);

  const close = (): void => {
    if (lookup !== null) setQuery('');
    setSelected(null);
    setLookup(null);
  };

  useBackStep(!showsList, close);

  const { anchor, keep } = useListScroll<HTMLDivElement>(!showsList);

  const all = useMemo(
    () => itemStocksOf(items.data ?? [], places.data ?? []),
    [items.data, places.data],
  );
  const deferredQuery = useDeferredValue(query);
  const shown = useMemo(
    () => all.filter((stock) => matchesStock(stock, deferredQuery)),
    [all, deferredQuery],
  );
  const openItem = useCallback(
    (row: Balance): void => {
      if (showsList) keep();
      setSelected(row);
      setLookup(null);
    },
    [keep, showsList],
  );

  const findItem = (value: string): Balance | undefined =>
    items.data?.find((row) => (row.itemCode ?? '').toUpperCase() === value.toUpperCase());

  const lookUp = (value: string, typed: boolean): void => {
    if (showsList) keep();
    forgetCode(queryClient, value);
    setSelected(null);
    setLookup({ code: value, seq: seq + 1, typed });
    setSeq(seq + 1);
  };

  const accept = (raw: string): void => {
    const value = raw.trim();

    if (value === '') return;

    const item = findItem(value);

    if (item === undefined) {
      lookUp(value, false);
      return;
    }

    signal('confirm');
    openItem(item);
  };

  const scanField = useScanField({ onScan: accept });

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const value = query.trim();

    if (value === '') return;

    const item = findItem(value);

    if (item !== undefined) {
      openItem(item);
      setQuery('');
      return;
    }

    if (all.some((stock) => matchesStock(stock, value))) return;

    lookUp(value, true);
  };

  if (holding && place.found !== null) {
    return (
      <div className="stock-inquiry">
        <HoldPanel
          lot={place.found}
          place={place}
          onClose={() => {
            setHolding(false);
          }}
        />
      </div>
    );
  }

  return (
    <div ref={anchor} className="stock-inquiry">
      <ScanZone
        field={scanField}
        label={t.scan.label}
        prompt={t.scan.prompt}
        error={missed === null || missed.typed ? undefined : t.scan.notFound(missed.code)}
        checking={finding ? t.place.loading : null}
      />
      <Steady holds={finding}>
        {opened === null ? null : (
          <>
            <StockCard
              code={opened.itemCode ?? ''}
              name={opened.itemName ?? ''}
              qty={items.isSuccess ? opened.onHandQty : null}
              uom={uom(opened.uomId)}
            >
              <OtherWarehouses itemId={opened.itemId} ownWarehouseId={warehouseId} uom={uom} />
            </StockCard>
            <WarehouseLots
              title={t.lots.legend}
              lots={lots}
              uom={uom}
              highlightLotId={null}
              noneText={t.lots.none}
            />
          </>
        )}

        {lookup !== null && code.isError ? (
          <FailureNotice
            failure={toApiError(code.error).kind === 'network' ? 'offline' : 'failed'}
            retry={() => {
              void code.refetch();
            }}
          />
        ) : null}

        {found?.kind === 'location' ? (
          <LocationStock
            key={lookup?.seq}
            location={found.location}
            ownWarehouseId={warehouseId}
            uom={uom}
          />
        ) : null}

        {found?.kind === 'other' && missed === null ? (
          <>
            <LotPlaceView place={place} ownWarehouseId={warehouseId} />
            {place.found === null || warehouseId === null ? null : (
              <WarehouseLots
                title={t.lots.sameItem}
                lots={lots}
                uom={uom}
                highlightLotId={place.found.lotId}
                noneText={null}
              />
            )}
            {place.found === null ? null : (
              <HoldBar
                key={lookup?.seq}
                lot={place.found}
                place={place}
                warehouseId={warehouseId}
                onHold={() => {
                  setHolding(true);
                }}
              />
            )}
          </>
        ) : null}

        {!showsList ? null : warehouse === null ? (
          <AlertBanner variant="warning" title={t.noWarehouse}>
            {t.noWarehouseHint}
          </AlertBanner>
        ) : (
          <>
            <section className="stock-inquiry__section" aria-label={t.items.legend}>
              <StickyListHead term={query}>
                <form className="stock-inquiry__search filter-box" role="search" onSubmit={submit}>
                  <label className="line-field">
                    <Icon name="search" size={18} />
                    <input
                      className="line-field__input"
                      type="search"
                      aria-label={t.search.label}
                      placeholder={t.search.label}
                      autoComplete="off"
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setLookup(null);
                      }}
                    />
                    {query === '' ? null : (
                      <IconButton
                        icon="close"
                        size="sm"
                        aria-label={messages.common.itemFilter.clear}
                        onClick={() => {
                          setQuery('');
                          setLookup(null);
                        }}
                      />
                    )}
                  </label>
                </form>
                <div className="stock-inquiry__title-row filter-box">
                  <h2 className="stock-inquiry__title">
                    {t.items.legend}
                    {loaded ? <span className="stock-inquiry__count">{shown.length}</span> : null}
                  </h2>
                  <Button
                    variant="outlined"
                    size="sm"
                    leadingIcon={<Icon name="history" size={18} />}
                    onClick={() => void navigate('/inout-history')}
                  >
                    {messages.inoutHistory.title}
                  </Button>
                </div>
              </StickyListHead>
              {missed?.typed === true ? (
                <AlertBanner variant="error" title={t.search.notFound(missed.code)} />
              ) : null}
              {items.isError ? (
                <FailureBanner
                  variant="error"
                  title={failureText(items.error, t.items.loadFailed)}
                  action={
                    <Button
                      variant="text"
                      onClick={() => {
                        void items.refetch();
                      }}
                    >
                      {t.retry}
                    </Button>
                  }
                />
              ) : null}
              {loaded && places.isError ? (
                <FailureBanner
                  variant="warning"
                  title={failureText(places.error, '') === null ? null : t.items.placesFailed}
                  action={
                    <Button
                      variant="text"
                      onClick={() => {
                        void places.refetch();
                      }}
                    >
                      {t.retry}
                    </Button>
                  }
                />
              ) : null}
              {items.isSuccess && all.length === 0 ? (
                <EmptyList compact text={t.items.none} />
              ) : null}
              {loaded && all.length > 0 && shown.length === 0 && missed === null ? (
                <EmptyList compact text={t.items.noMatch(query.trim())} />
              ) : null}
              {items.isError || (loaded && shown.length === 0) ? null : (
                <ItemTable
                  rows={loaded ? shown : NO_STOCKS}
                  loading={!loaded}
                  uom={uom}
                  onOpen={openItem}
                />
              )}
            </section>
          </>
        )}
      </Steady>
    </div>
  );
};
