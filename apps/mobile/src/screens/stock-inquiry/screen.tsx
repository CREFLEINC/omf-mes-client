import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import {
  Fragment,
  memo,
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
  type FormEvent,
} from 'react';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useListScroll } from '../../patterns/list-scroll';
import { useLoadFailure } from '../../patterns/load-failure';
import { useUomCodes } from '../../patterns/masters';
import { toApiError } from '../../patterns/request';
import { rowNumberStyle } from '../../patterns/row-number';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { TaskHeader } from '../../patterns/task-header';
import { useWarehouses } from '../../patterns/terminal-warehouse';
import { useScanField } from '../../patterns/use-scan-field';
import { PRODUCTION_WAREHOUSE } from '../../patterns/warehouse-types';
import { useTerminalWarehouse } from '../putaway/queries';
import { forgetCode, useCodeLookup, type CodeQuery, type OpenedItem } from './code-lookup';
import { itemStocksOf, type ItemStock } from './item-stocks';
import { LocationStock } from './location-stock';
import { useLotPlace } from './lot-place/use-lot-place';
import { HoldBar } from './lot-place/hold-bar';
import { HoldPanel } from './lot-place/hold-panel';
import { FailureNotice, LotPlaceView } from './lot-place/view';
import { MaterialRequestPanel } from './material-request/panel';
import { byPlace, LotTable, PlaceName, qtyText } from './lot-table';
import { OtherWarehouses } from './other-warehouses';
import { useItemBalances, useLotBalances, usePlaceBalances, type Balance } from './queries';
import './screen.css';
import '../../patterns/line-field.css';
import '../../patterns/list-box.css';

const t = messages.stockInquiry;

const matches = (balance: Balance, query: string): boolean => {
  const needle = query.trim().toUpperCase();

  return (
    needle === '' ||
    (balance.itemCode ?? '').toUpperCase().includes(needle) ||
    (balance.itemName ?? '').toUpperCase().includes(needle)
  );
};

const ItemTable = memo(function ItemTable({
  rows,
  uom,
  onOpen,
}: {
  rows: ItemStock[];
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
        <tbody>
          {rows.map(({ key, item, places }, index) => {
            const [first, ...rest] = places;
            const span = Math.max(1, places.length);

            return (
              <Fragment key={key}>
                <tr data-first="true">
                  <td rowSpan={span} className="stock-table__no">
                    {index + 1}
                  </td>
                  <td rowSpan={span} className="stock-table__item">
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
                      <span className="stock-table__name">{item.itemName ?? ''}</span>
                      {rest.length === 0 ? null : (
                        <span className="stock-table__sum">
                          {t.items.total(`${qtyText(item.onHandQty)} ${uom(item.uomId)}`.trim())}
                        </span>
                      )}
                      {item.inTransitQty ? (
                        <span className="stock-table__sum">
                          {t.items.inTransit(
                            `${qtyText(item.inTransitQty)} ${uom(item.uomId)}`.trim(),
                          )}
                        </span>
                      ) : null}
                    </button>
                  </td>
                  {first === undefined ? (
                    <td className="stock-table__none">{t.items.noPlace}</td>
                  ) : (
                    <td className="stock-table__place">
                      <PlaceName balance={first.place} />
                    </td>
                  )}
                  <td className="stock-table__num">
                    <span>{qtyText(first?.onHandQty ?? item.onHandQty)}</span>
                    <small>{uom(item.uomId)}</small>
                  </td>
                </tr>
                {rest.map((each) => (
                  <tr key={each.key}>
                    <td className="stock-table__place">
                      <PlaceName balance={each.place} />
                    </td>
                    <td className="stock-table__num">
                      <span>{qtyText(each.onHandQty)}</span>
                      <small>{uom(item.uomId)}</small>
                    </td>
                  </tr>
                ))}
              </Fragment>
            );
          })}
        </tbody>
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
      {lots.isPending ? <p role="status">{t.lots.loading}</p> : null}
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
  const [requesting, setRequesting] = useState(false);
  const code = useCodeLookup(lookup);
  const found = lookup === null ? undefined : code.data;
  const uoms = useUomCodes(warehouseId !== null || found?.kind === 'location');
  const uomCodes = uoms.data;
  const uom = useCallback((uomId: number): string => uomCodes?.get(uomId) ?? '', [uomCodes]);
  const place = useLotPlace(found?.kind === 'other' ? lookup : null);
  const foundItem = found?.kind === 'item' ? found.item : null;
  const opened =
    selected ?? items.data?.find((row) => row.itemId === foundItem?.itemId) ?? foundItem;
  const warehouses = useWarehouses(warehouseId !== null && opened !== null);
  const canRequest =
    warehouses.data?.find((each) => each.warehouseId === warehouseId)?.warehouseTypeCode ===
    PRODUCTION_WAREHOUSE;
  const lots = useLotBalances(warehouseId, opened?.itemId ?? place.found?.itemId ?? null);
  const missed = lookup !== null && place.notFound ? lookup : null;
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
    () => all.filter(({ item }) => matches(item, deferredQuery)),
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

    if (all.some(({ item: row }) => matches(row, value))) return;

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

  if (requesting && canRequest && opened !== null && warehouseId !== null) {
    return (
      <MaterialRequestPanel
        item={opened}
        onHandQty={items.isSuccess ? opened.onHandQty : null}
        uomCode={uom(opened.uomId)}
        warehouseId={warehouseId}
        warehouses={warehouses.data ?? []}
        onClose={() => {
          setRequesting(false);
        }}
      />
    );
  }

  return (
    <div ref={anchor} className="stock-inquiry">
      <ScanZone
        field={scanField}
        label={t.scan.label}
        prompt={t.scan.prompt}
        error={missed === null || missed.typed ? undefined : t.scan.notFound(missed.code)}
      />

      {opened === null ? null : (
        <>
          <TaskHeader
            fields={[
              { label: t.head.item, value: opened.itemCode ?? '', strong: true },
              { label: t.head.itemName, value: opened.itemName ?? '', caption: true },
              ...(items.isSuccess
                ? [
                    {
                      label: t.head.onHand,
                      value: `${qtyText(opened.onHandQty)} ${uom(opened.uomId)}`.trim(),
                    },
                  ]
                : []),
            ]}
          />
          <OtherWarehouses itemId={opened.itemId} ownWarehouseId={warehouseId} uom={uom} />
          <WarehouseLots
            title={t.lots.legend}
            lots={lots}
            uom={uom}
            highlightLotId={null}
            noneText={t.lots.none}
          />
          {canRequest ? (
            <BottomActionBar
              secondary={{
                label: messages.stockInquiry.request.open,
                icon: 'move_to_inbox',
                onClick: () => {
                  setRequesting(true);
                },
              }}
            />
          ) : null}
        </>
      )}

      {lookup !== null && code.isPending ? <p role="status">{t.place.loading}</p> : null}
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
          <LotPlaceView place={place} />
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

      {!showsList ? null : warehouse === undefined ? (
        <p role="status">{t.warehouseLoading}</p>
      ) : warehouse === null ? (
        <AlertBanner variant="warning" title={t.noWarehouse}>
          {t.noWarehouseHint}
        </AlertBanner>
      ) : (
        <>
          <form className="stock-inquiry__search" role="search" onSubmit={submit}>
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
            </label>
          </form>
          {missed?.typed === true ? (
            <AlertBanner variant="error" title={t.search.notFound(missed.code)} />
          ) : null}

          <section className="stock-inquiry__section" aria-label={t.items.legend}>
            <h2 className="stock-inquiry__title">
              {t.items.legend}
              {loaded ? <span className="stock-inquiry__count">{shown.length}</span> : null}
            </h2>
            {items.isPending || (items.isSuccess && places.isPending) ? (
              <p role="status">{t.items.loading}</p>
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
              <AlertBanner variant="info" title={t.items.none} />
            ) : null}
            {loaded && all.length > 0 && shown.length === 0 && missed === null ? (
              <AlertBanner variant="info" title={t.items.noMatch(query.trim())} />
            ) : null}
            {!loaded || shown.length === 0 ? null : (
              <ItemTable rows={shown} uom={uom} onOpen={openItem} />
            )}
          </section>
        </>
      )}
    </div>
  );
};
