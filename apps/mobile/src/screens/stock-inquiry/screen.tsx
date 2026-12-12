import { AlertBanner, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { memo, useCallback, useDeferredValue, useMemo, useState, type FormEvent } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { playErrorTone } from '../../patterns/error-tone';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useLoadFailure } from '../../patterns/load-failure';
import { findLot } from '../../patterns/lots';
import { shortLotNos } from '../../patterns/lot-short-no';
import { useUomCodes } from '../../patterns/masters';
import { rowNumberStyle } from '../../patterns/row-number';
import { useScreenTitle } from '../../patterns/screen-title';
import { TaskHeader } from '../../patterns/task-header';
import { useTerminalWarehouse } from '../putaway/queries';
import { useItemBalances, useLotBalances, type Balance } from './queries';
import './screen.css';

const t = messages.stockInquiry;

/** 수량 — 천 단위 쉼표. 소수는 있는 만큼만. */
const qtyText = (value: number): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: 6 });

const byItemCode = (left: Balance, right: Balance): number =>
  (left.itemCode ?? '').localeCompare(right.itemCode ?? '');

/** LOT 줄은 위치 · LOT 번호 차례 — 선반을 도는 차례와 같다. */
const byPlace = (left: Balance, right: Balance): number =>
  (left.locationCode ?? '').localeCompare(right.locationCode ?? '') ||
  (left.lotNo ?? '').localeCompare(right.lotNo ?? '');

const matches = (balance: Balance, query: string): boolean => {
  const needle = query.trim().toUpperCase();

  return (
    needle === '' ||
    (balance.itemCode ?? '').toUpperCase().includes(needle) ||
    (balance.itemName ?? '').toUpperCase().includes(needle)
  );
};

/* 칠 때마다 다시 그리지 않게 묶는다 — 거른 줄이 바뀔 때만 그린다(성능 점검 중-5). */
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
    <div className="stock-table__box">
      <table className="stock-table" style={rowNumberStyle(rows.length)}>
        <colgroup>
          <col className="stock-table__col-no" />
          <col />
          <col className="stock-table__col-qty" />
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
  const shorts = shortLotNos(
    rows.flatMap((row) => (row.lotNo === null || row.lotNo === undefined ? [] : [row.lotNo])),
  );

  return (
    <div className="stock-table__box">
      <table className="stock-table" style={rowNumberStyle(rows.length)}>
        <colgroup>
          <col className="stock-table__col-no" />
          <col className="stock-table__col-lot" />
          <col />
          <col className="stock-table__col-qty" />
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
              <td className="stock-table__lot">
                {row.lotNo === null || row.lotNo === undefined
                  ? t.lots.noLot
                  : (shorts.get(row.lotNo) ?? row.lotNo)}
              </td>
              <td className="stock-table__place">
                <FitName text={row.locationCode ?? ''} min={10} lines={1} plain />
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

/**
 * PDA 재고 조회 — 이 PDA 에 지정된 창고의 재고(사용자 지시 2026-12-11).
 *
 * 처음은 품목 표(No · 품목 코드/품목명 두 줄 · 현재고). 줄을 누르거나 찾기 칸에 LOT 라벨을 찍으면 그 품목의 LOT 표(No · LOT ·
 * 위치 · 수량)로 들어간다. 찍은 LOT 줄은 파란 띠로 표시한다. 앱바 ← 가 품목 표로 돌아온다.
 */
export const StockInquiryScreen = () => {
  useScreenTitle(t.title);

  const { client } = useApiClient();
  const failureText = useLoadFailure();
  const warehouse = useTerminalWarehouse();
  const warehouseId = warehouse?.warehouseId ?? null;
  const items = useItemBalances(warehouseId);
  const uoms = useUomCodes(warehouseId !== null);
  const uomCodes = uoms.data;
  const uom = useCallback((uomId: number): string => uomCodes?.get(uomId) ?? '', [uomCodes]);

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Balance | null>(null);
  const [scannedLotId, setScannedLotId] = useState<number | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const lots = useLotBalances(warehouseId, selected?.itemId ?? null);

  const close = (): void => {
    setSelected(null);
    setScannedLotId(null);
  };

  useBackStep(selected !== null, close);

  const open = (balance: Balance, lotId: number | null = null): void => {
    setSelected(balance);
    setScannedLotId(lotId);
    setSearchError(null);
  };

  /*
   * 품목 표 — 정렬은 받은 값이 바뀔 때만, 거르기는 찾기 칸 값이 늦게 따라와도 되게(useDeferredValue) 해 칸에 치는 글자가
   * 표를 기다리지 않는다(성능 점검 중-5 — 글자마다 2,000줄을 다시 정렬했다). Enter 판정은 칸 값 그대로 본다.
   */
  const all = useMemo(() => [...(items.data ?? [])].sort(byItemCode), [items.data]);
  const deferredQuery = useDeferredValue(query);
  const shown = useMemo(
    () => all.filter((row) => matches(row, deferredQuery)),
    [all, deferredQuery],
  );
  const openItem = useCallback((row: Balance): void => {
    setSelected(row);
    setScannedLotId(null);
    setSearchError(null);
  }, []);

  /*
   * Enter(스캐너도 끝에 Enter 를 보낸다) — 품목 코드가 꼭 맞으면 그 품목을, 아니면 LOT 라벨로 보고 그 LOT 의 품목을 연다.
   * 글자로 거르는 것은 칠 때마다 표에 바로 걸린다.
   */
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const value = query.trim();

    if (value === '') return;

    const exact = all.find((row) => (row.itemCode ?? '').toUpperCase() === value.toUpperCase());

    if (exact !== undefined) {
      open(exact);
      setQuery('');
      return;
    }

    if (all.some((row) => matches(row, value))) return;

    setSearching(true);
    setSearchError(null);

    try {
      const lot = await findLot(client, value);
      const owner = lot === null ? undefined : all.find((row) => row.itemId === lot.itemId);

      if (lot === null || owner === undefined) {
        playErrorTone();
        setSearchError(t.search.notFound(value));
        return;
      }

      open(owner, lot.lotId);
      setQuery('');
    } catch {
      playErrorTone();
      setSearchError(t.search.lookupFailed);
    } finally {
      setSearching(false);
    }
  };

  if (warehouse === undefined) {
    return (
      <div className="stock-inquiry">
        <p role="status">{t.warehouseLoading}</p>
      </div>
    );
  }

  if (warehouse === null) {
    return (
      <div className="stock-inquiry">
        <AlertBanner variant="warning" title={t.noWarehouse} />
      </div>
    );
  }

  if (selected !== null) {
    const lotRows = [...(lots.data ?? [])].filter((row) => row.onHandQty !== 0).sort(byPlace);

    return (
      <div className="stock-inquiry">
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
        <section className="stock-inquiry__section" aria-label={t.lots.legend}>
          <h2 className="stock-inquiry__title">
            {t.lots.legend}
            {lotRows.length === 0 ? null : (
              <span className="stock-inquiry__count">{lotRows.length}</span>
            )}
          </h2>
          {lots.isPending ? <p role="status">{t.lots.loading}</p> : null}
          {lots.isError ? (
            <FailureBanner variant="error" title={failureText(lots.error, t.lots.loadFailed)} />
          ) : null}
          {lots.isSuccess && lotRows.length === 0 ? (
            <AlertBanner variant="info" title={t.lots.none} />
          ) : null}
          {lotRows.length === 0 ? null : (
            <LotTable rows={lotRows} uom={uom} highlightLotId={scannedLotId} />
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="stock-inquiry">
      <p className="stock-inquiry__warehouse">
        <Icon name="warehouse" size={18} />
        <span>{warehouse.warehouseName}</span>
      </p>
      <form
        className="stock-inquiry__search"
        role="search"
        onSubmit={(event) => {
          void submit(event);
        }}
      >
        <TextField
          label={t.search.label}
          type="search"
          size="lg"
          fullWidth
          value={query}
          disabled={searching}
          onChange={(event) => {
            setQuery(event.target.value);
            setSearchError(null);
          }}
        />
      </form>
      {searchError === null ? null : <AlertBanner variant="error" title={searchError} />}

      <section className="stock-inquiry__section" aria-label={t.items.legend}>
        <h2 className="stock-inquiry__title">
          {t.items.legend}
          {items.isSuccess ? <span className="stock-inquiry__count">{shown.length}</span> : null}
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
        {items.isSuccess && all.length > 0 && shown.length === 0 && searchError === null ? (
          <AlertBanner variant="info" title={t.items.noMatch(query.trim())} />
        ) : null}
        {shown.length === 0 ? null : <ItemTable rows={shown} uom={uom} onOpen={openItem} />}
      </section>
    </div>
  );
};
