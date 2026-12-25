import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { memo, useCallback, useDeferredValue, useMemo, useState, type FormEvent } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useLoadFailure } from '../../patterns/load-failure';
import { locationShownName } from '../../patterns/location-label';
import { listLotNos } from '../../patterns/lot-short-no';
import { useUomCodes } from '../../patterns/masters';
import { rowNumberStyle } from '../../patterns/row-number';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { TaskHeader } from '../../patterns/task-header';
import { useScanField } from '../../patterns/use-scan-field';
import { useTerminalWarehouse } from '../putaway/queries';
import { forgetLotPlace, useLotPlace, type LotQuery } from './lot-place/use-lot-place';
import { LotPlaceView } from './lot-place/view';
import { useItemBalances, useLotBalances, type Balance } from './queries';
import './screen.css';
import '../../patterns/line-field.css';
import '../../patterns/list-box.css';

const t = messages.stockInquiry;

const qtyText = (value: number): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: 6 });

const byItemCode = (left: Balance, right: Balance): number =>
  (left.itemCode ?? '').localeCompare(right.itemCode ?? '');

const byPlace = (left: Balance, right: Balance): number =>
  (left.locationCode ?? '').localeCompare(right.locationCode ?? '') ||
  (left.lotNo ?? '').localeCompare(right.lotNo ?? '');

const PlaceCell = ({ balance }: { balance: Balance }) => {
  const code = balance.locationCode ?? '';
  const shown = locationShownName({
    locationCode: code,
    locationName: balance.locationName,
    aliasName: balance.locationAliasName,
  });

  return shown === '' ? (
    <FitName text={code} min={10} lines={1} plain />
  ) : (
    <span className="stock-table__place-line">
      <span className="stock-table__place-name">{shown}</span>
      <span className="stock-table__place-code">({code})</span>
    </span>
  );
};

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
  rows: Balance[];
  uom: (uomId: number) => string;
  onOpen: (balance: Balance) => void;
}) {
  return (
    <div className="list-box">
      <table className="stock-table" style={rowNumberStyle(rows.length)}>
        <colgroup>
          <col className="stock-table__col-no" />
          <col />
          <col className="stock-table__col-qty" />
          <col className="stock-table__col-transit" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="stock-table__no">
              {t.items.columns.no}
            </th>
            <th scope="col">{t.items.columns.item}</th>
            <th scope="col" className="stock-table__num">
              {t.items.columns.qty}
            </th>
            <th scope="col" className="stock-table__num">
              {t.items.columns.inTransit}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.itemId}>
              <td className="stock-table__no">{index + 1}</td>
              <td className="stock-table__item">
                <button
                  type="button"
                  className="stock-table__open"
                  aria-label={t.items.open(`${row.itemCode ?? ''} ${row.itemName ?? ''}`.trim())}
                  onClick={() => {
                    onOpen(row);
                  }}
                >
                  <span className="stock-table__code">{row.itemCode ?? ''}</span>
                  <span className="stock-table__name">{row.itemName ?? ''}</span>
                </button>
              </td>
              <td className="stock-table__num">
                <span>{qtyText(row.onHandQty)}</span>
                <small>{uom(row.uomId)}</small>
              </td>
              {row.inTransitQty ? (
                <td className="stock-table__num">{qtyText(row.inTransitQty)}</td>
              ) : (
                <td className="stock-table__num stock-table__none">{t.items.noTransit}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});

const LotTable = ({
  rows,
  uom,
  highlightLotId,
}: {
  rows: Balance[];
  uom: (uomId: number) => string;
  highlightLotId: number | null;
}) => {
  const shorts = listLotNos(
    rows.flatMap((row) => (row.lotNo === null || row.lotNo === undefined ? [] : [row.lotNo])),
  );

  return (
    <div className="list-box">
      <table className="stock-table stock-table--lots" style={rowNumberStyle(rows.length)}>
        <colgroup>
          <col className="stock-table__col-no" />
          <col span={3} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="stock-table__no">
              {t.lots.columns.no}
            </th>
            <th scope="col">{t.lots.columns.lot}</th>
            <th scope="col">{t.lots.columns.location}</th>
            <th scope="col" className="stock-table__num">
              {t.lots.columns.qty}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={`${String(row.lotId)}/${String(row.locationId)}/${row.qualityStatusCode ?? ''}/${row.inventoryStatusCode ?? ''}`}
              data-current={row.lotId != null && row.lotId === highlightLotId}
            >
              <td className="stock-table__no">{index + 1}</td>
              <td data-full-lot={row.lotNo} className="stock-table__lot">
                {row.lotNo === null || row.lotNo === undefined
                  ? t.lots.noLot
                  : (shorts.get(row.lotNo) ?? row.lotNo)}
              </td>
              <td className="stock-table__place">
                <PlaceCell balance={row} />
              </td>
              <td className="stock-table__num">
                <span>{qtyText(row.onHandQty)}</span>
                <small>{uom(row.uomId)}</small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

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

type Lookup = LotQuery & { typed: boolean };

export const StockInquiryScreen = () => {
  useScreenTitle(t.title);

  const queryClient = useQueryClient();
  const failureText = useLoadFailure();
  const warehouse = useTerminalWarehouse();
  const warehouseId = warehouse?.warehouseId ?? null;
  const items = useItemBalances(warehouseId);
  const uoms = useUomCodes(warehouseId !== null);
  const uomCodes = uoms.data;
  const uom = useCallback((uomId: number): string => uomCodes?.get(uomId) ?? '', [uomCodes]);

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Balance | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [seq, setSeq] = useState(0);
  const place = useLotPlace(lookup);
  const lots = useLotBalances(warehouseId, selected?.itemId ?? place.found?.itemId ?? null);
  const showsLot = lookup !== null && !place.notFound;

  const close = (): void => {
    if (lookup !== null) setQuery('');
    setSelected(null);
    setLookup(null);
  };

  useBackStep(selected !== null || showsLot, close);

  const all = useMemo(() => [...(items.data ?? [])].sort(byItemCode), [items.data]);
  const deferredQuery = useDeferredValue(query);
  const shown = useMemo(
    () => all.filter((row) => matches(row, deferredQuery)),
    [all, deferredQuery],
  );
  const openItem = useCallback((row: Balance): void => {
    setSelected(row);
    setLookup(null);
  }, []);

  const findItem = (value: string): Balance | undefined =>
    all.find((row) => (row.itemCode ?? '').toUpperCase() === value.toUpperCase());

  const lookUpLot = (code: string, typed: boolean): void => {
    forgetLotPlace(queryClient, code);
    setSelected(null);
    setLookup({ code, seq: seq + 1, typed });
    setSeq(seq + 1);
  };

  const accept = (raw: string): void => {
    const value = raw.trim();

    if (value === '') return;

    const item = findItem(value);

    if (item === undefined) {
      lookUpLot(value, false);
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

    if (all.some((row) => matches(row, value))) return;

    lookUpLot(value, true);
  };

  const missed = lookup !== null && place.notFound ? lookup : null;

  return (
    <div className="stock-inquiry">
      <ScanZone
        field={scanField}
        label={t.scan.label}
        prompt={t.scan.prompt}
        error={missed === null || missed.typed ? undefined : t.scan.notFound(missed.code)}
      />

      {selected === null ? null : (
        <>
          <TaskHeader
            fields={[
              { label: t.head.item, value: selected.itemCode ?? '', strong: true },
              { label: t.head.itemName, value: selected.itemName ?? '', caption: true },
              {
                label: t.head.onHand,
                value: `${qtyText(selected.onHandQty)} ${uom(selected.uomId)}`.trim(),
              },
            ]}
          />
          <WarehouseLots
            title={t.lots.legend}
            lots={lots}
            uom={uom}
            highlightLotId={null}
            noneText={t.lots.none}
          />
        </>
      )}

      {showsLot ? (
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
        </>
      ) : null}

      {selected !== null || showsLot ? null : warehouse === undefined ? (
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
              {items.isSuccess ? (
                <span className="stock-inquiry__count">{shown.length}</span>
              ) : null}
            </h2>
            {items.isPending ? <p role="status">{t.items.loading}</p> : null}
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
            {items.isSuccess && all.length === 0 ? (
              <AlertBanner variant="info" title={t.items.none} />
            ) : null}
            {items.isSuccess && all.length > 0 && shown.length === 0 && missed === null ? (
              <AlertBanner variant="info" title={t.items.noMatch(query.trim())} />
            ) : null}
            {shown.length === 0 ? null : <ItemTable rows={shown} uom={uom} onOpen={openItem} />}
          </section>
        </>
      )}
    </div>
  );
};
