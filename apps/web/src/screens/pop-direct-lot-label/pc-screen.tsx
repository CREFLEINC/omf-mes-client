import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcSearchField,
  PcSearchTools,
  pcMidColumn,
  pcPickColumn,
  pcQtyColumn,
  pcTextColumn,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
} from '../../patterns/pop-pc';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PuIcon, PuScreen } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelPrinterChip } from '../pop-material-lot-label/label-printer';
import {
  PRINTED_RECENT,
  PRINT_FAILED,
  placeViewOf,
  type DirectRegistrationLot,
} from './direct-lots';
import { DirectReasonDialog } from './reason-dialog';
import { useDirectLotLabel, type DirectOrder } from './use-direct-lot-label';
import { PeriodField } from '../pop-work-history/period-field';

const tp = messages.popWorkHistory.period;

const t = messages.popDirectLotLabel;
const stock = messages.popStockInquiry;

const orNone = (value: string | null | undefined): string => value || stock.none;

const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

const ORDER_MARK: Record<DirectOrder, string> = { location: ' ▲', oldest: ' ▲', newest: ' ▼' };

const placeCodeOf = (lot: DirectRegistrationLot, showsWarehouse: boolean): string => {
  if (lot.warehouseCode === null) return stock.none;
  if (!showsWarehouse) return lot.locationCode ?? lot.warehouseCode;
  const place = placeViewOf(lot);

  return orNone(place?.code ?? place?.name);
};

const placeNameOf = (lot: DirectRegistrationLot): string =>
  orNone(lot.warehouseCode === null ? lot.place : lot.locationAliasName);

export const PcDirectLotLabel = () => {
  const label = useDirectLotLabel();
  const { rows, selected, chosen, isBusy, isPrintedTab, order, scanFilter, reasonDialog } = label;
  const searchRef = useRef<HTMLInputElement>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const query = label.query.trim();

  useEffect(() => {
    if (label.revealId !== null) setCursor(label.revealId);
  }, [label.revealId]);

  const toggle = (lotId: number): void => {
    setCursor(lotId);
    if (!isBusy) label.toggle(lotId);
  };

  const submit = (): void => {
    if (isBusy) return;
    if (query === '') void label.current.refetch();
    else void label.submitScan(query, true);
    searchRef.current?.select();
  };

  const reset = (): void => {
    if (!label.isWarehouseTerminal) label.changeWarehouse(null);
    label.clearScanFilter();
    label.chooseTab('UNPRINTED');
    label.changeOrder('location');
    label.changeDates(null);
    setCursor(null);
  };

  usePcShortcuts({ F8: submit, F9: label.requestPrint });
  usePcRowKeys({
    ids: rows.map((lot) => lot.lotId),
    current: cursor,
    onMove: setCursor,
    onToggle: toggle,
  });

  const sortHeader = (text: string, isOn: boolean, onSort: () => void) => (
    <button type="button" className="psi-sort" title={t.pc.sort(text)} onClick={onSort}>
      {text}
      {isOn ? ORDER_MARK[order] : null}
    </button>
  );
  const timeHeader = (text: string) =>
    sortHeader(text, order !== 'location', () => {
      label.changeOrder(order === 'oldest' ? 'newest' : 'oldest');
    });

  const columns: PcColumn<DirectRegistrationLot>[] = [
    pcPickColumn({
      allLabel: t.pc.selectAll,
      isAllOn: label.allOn,
      onToggleAll: isPrintedTab
        ? null
        : () => {
            label.selectAll(!label.allOn);
          },
      labelOf: (lot) => t.table.choose(lot.lotNo),
      isOn: (lot) => selected.has(lot.lotId),
      isLocked: isBusy,
      onToggle: (lot) => {
        toggle(lot.lotId);
      },
    }),
    pcMidColumn('no', stock.columns.no, 52, (_lot, index) => index + 1),
    pcTextColumn(
      'placeName',
      sortHeader(t.pc.placeName, order === 'location', () => {
        label.changeOrder('location');
      }),
      120,
      placeNameOf,
    ),
    pcTextColumn('placeCode', t.pc.placeCode, label.isWarehouseTerminal ? 170 : 220, (lot) =>
      placeCodeOf(lot, !label.isWarehouseTerminal),
    ),
    pcTextColumn('itemCode', stock.columns.itemCode, 128, (lot) => lot.item.itemCode),
    pcTextColumn('itemName', stock.columns.itemName, undefined, (lot) => lot.item.itemName),
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 150,
      render: (lot) => <PcItemSpec of={{ itemCode: lot.item.itemCode }} />,
    },
    pcTextColumn('lotNo', t.table.lotNo, 330, (lot) => lot.lotNo),
    pcMidColumn('lotType', t.table.lotType, 72, (lot) => t.lotType[lot.lotTypeCode]),
    {
      ...pcQtyColumn<DirectRegistrationLot>('labelQty', t.pc.labelQty, 100, (lot) => (
        <span className={lot.labelQtyChanged ? 'psi-warn' : undefined}>
          {formatQty(lot.labelQty)}
        </span>
      )),
      title: (lot) => (lot.labelQtyChanged ? t.qtyChanged : null),
    },
    pcMidColumn('uom', stock.columns.uom, 52, (lot) => lot.uomCode),
    pcTextColumn('registrationNo', t.pc.registrationNo, 176, (lot) => lot.registrationNo),
    ...(isPrintedTab
      ? [
          pcMidColumn<DirectRegistrationLot>('postedAt', t.pc.postedAt, 110, (lot) =>
            shortAt(lot.postedAt),
          ),
          pcMidColumn<DirectRegistrationLot>(
            'lastIssuedAt',
            timeHeader(t.pc.lastIssuedAt),
            110,
            (lot) => (lot.labelIssue === null ? stock.none : shortAt(lot.labelIssue.lastIssuedAt)),
          ),
          pcQtyColumn<DirectRegistrationLot>(
            'issueCount',
            t.pc.issueCount,
            82,
            (lot) => lot.labelIssue?.issueCount ?? 0,
          ),
        ]
      : [
          pcMidColumn<DirectRegistrationLot>('postedAt', timeHeader(t.pc.postedAt), 110, (lot) =>
            shortAt(lot.postedAt),
          ),
          pcMidColumn<DirectRegistrationLot>('output', t.pc.output, 80, (lot) =>
            lot.labelIssue?.lastPrintOutcomeCode === PRINT_FAILED ? (
              <span className="psi-bad">{t.pc.failed}</span>
            ) : (
              t.pc.unprinted
            ),
          ),
        ]),
  ];

  const hasCondition = query !== '' || scanFilter !== null || label.chosenWarehouseId !== null;
  const tabText = { UNPRINTED: t.pc.unprinted, PRINTED: t.pc.printed };

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PopTopPrinter>
        <LabelPrinterChip printer={label.printer} isLocked={isBusy} />
      </PopTopPrinter>
      <PopWorkerMissingBanner workerNo={label.workerNo} />

      <PuScreen className="psi-body is-single">
        <div className="psi-cond">
          {label.isWarehouseTerminal ? null : (
            <label className="psi-cell">
              {t.warehouse.label}
              <select
                className="psi-input psi-wh"
                value={label.chosenWarehouseId ?? ''}
                disabled={isBusy || label.warehouses.isError}
                onChange={(event) => {
                  label.changeWarehouse(
                    event.target.value === '' ? null : Number(event.target.value),
                  );
                }}
              >
                <option value="">{t.warehouse.all}</option>
                {label.plantWarehouses.map((warehouse) => (
                  <option key={warehouse.warehouseId} value={warehouse.warehouseId}>
                    {`${warehouse.warehouseCode} ${warehouse.warehouseName}`}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="psi-cell">
            {t.pc.state}
            <div className="psi-choices" role="group" aria-label={t.pc.state}>
              {(['UNPRINTED', 'PRINTED'] as const).map((each) => (
                <button
                  key={each}
                  type="button"
                  aria-pressed={label.tab === each}
                  disabled={isBusy}
                  onClick={() => {
                    if (each === label.tab) return;
                    label.chooseTab(each);
                    setCursor(null);
                  }}
                >
                  {each === 'UNPRINTED' && label.unprintedCount !== null
                    ? `${tabText[each]} ${label.unprintedCount.toLocaleString('ko-KR')}`
                    : tabText[each]}
                </button>
              ))}
            </div>
          </div>
          <PeriodField
            label={tp.by.registered}
            value={label.dates}
            isLocked={isBusy}
            onChange={label.changeDates}
            onAll={() => {
              label.changeDates(null);
            }}
          />
          <PcSearchField
            label={stock.search.label}
            placeholder={t.pc.search}
            value={label.query}
            inputRef={searchRef}
            isLocked={isBusy}
            onChange={label.changeQuery}
            onSubmit={submit}
          />
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            isLocked={isBusy}
            onReset={reset}
            onSubmit={submit}
          />
        </div>

        <section className="psi-section">
          <div className="psi-head">
            <h2>{t.table.label}</h2>
            {scanFilter === null ? null : (
              <button
                type="button"
                className="psi-filter"
                aria-label={`${scanFilter.kind === 'location' ? scanFilter.label : scanFilter.batchNo} ${stock.filter.clear}`}
                disabled={isBusy}
                onClick={label.clearScanFilter}
              >
                <span>
                  {scanFilter.kind === 'location'
                    ? stock.filter.location(scanFilter.label)
                    : t.pc.batch(scanFilter.batchNo)}
                </span>
                <PuIcon name="x" />
              </button>
            )}
            {label.scanError !== null ? (
              <span className="psi-note is-error" role="alert">
                {label.scanError}
              </span>
            ) : label.current.data === undefined ? null : (
              <span className="psi-note">{t.pc.rows(rows.length)}</span>
            )}
            {isPrintedTab && label.current.data?.truncated === true ? (
              <span className="psi-note">{t.search.recentOnly(PRINTED_RECENT)}</span>
            ) : null}
            <div className="psi-tools">
              <span className="psi-note" role="status">
                {label.progress !== null
                  ? t.bar.running(label.progress.done + 1, label.progress.total)
                  : label.workerNo === null
                    ? stock.bar.worker
                    : chosen.length === 0
                      ? null
                      : t.pc.picked(chosen.length)}
              </span>
              {chosen.length === 0 ? null : (
                <button
                  type="button"
                  className="psi-btn"
                  disabled={isBusy}
                  onClick={() => {
                    label.selectAll(false);
                  }}
                >
                  {t.bar.clearSelection}
                </button>
              )}
              <button
                type="button"
                className="psi-btn is-primary"
                aria-keyshortcuts="F9"
                disabled={!label.canPrint}
                onClick={label.requestPrint}
              >
                {isPrintedTab
                  ? t.bar.reprint
                  : chosen.length === 0
                    ? t.bar.printNone
                    : t.bar.print(chosen.length)}
                <kbd>F9</kbd>
              </button>
            </div>
          </div>
          <PcGrid
            key={`${label.tab}|${order}|${JSON.stringify(label.filter)}`}
            label={t.table.label}
            storageKey="omf-mes:pop-pc:columns:direct-lot-label"
            columns={columns}
            rows={rows}
            rowKey={(lot) => String(lot.lotId)}
            isCurrent={(lot) => lot.lotId === cursor}
            isCursor
            revealKey={cursor}
            rowClass={(lot) => selected.has(lot.lotId) && 'is-picked'}
            isLoading={label.current.isPending && label.plantId !== null}
            onRowClick={(lot) => {
              toggle(lot.lotId);
            }}
            empty={
              label.current.isError ? (
                <PcLoadFailed
                  title={t.empty.loadFailedTitle}
                  retryLabel={t.empty.retry}
                  onRetry={() => void label.current.refetch()}
                />
              ) : label.dates !== null ? (
                tp.empty
              ) : hasCondition ? (
                t.empty.searchTitle(tabText[label.tab])
              ) : isPrintedTab ? (
                t.empty.printedTitle
              ) : (
                t.empty.unprintedTitle
              )
            }
          />
        </section>
      </PuScreen>

      {reasonDialog.isOpen ? (
        <DirectReasonDialog
          reasons={reasonDialog.reasons}
          count={chosen.length}
          needCount={reasonDialog.needCount}
          isReprint={isPrintedTab}
          onCancel={reasonDialog.cancel}
          onConfirm={reasonDialog.confirm}
        />
      ) : null}
    </main>
  );
};
