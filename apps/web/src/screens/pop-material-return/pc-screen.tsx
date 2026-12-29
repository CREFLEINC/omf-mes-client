import { isForbidden } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { useLotUnits, withLotUnit } from '../../patterns/lot-unit';
import { localName } from '../../patterns/master-name';
import { formatBaseQty, formatQty, isCountUom } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  PcButton,
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcPageNav,
  PcQtyInput,
  PcSearchField,
  PcSearchTools,
  PcSection,
  pcMidColumn,
  pcPickColumn,
  pcQtyColumn,
  pcTextColumn,
  rowsBefore,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
  PcSplit,
} from '../../patterns/pop-pc';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PuIcon, PuScreen } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { toApiError } from '../../patterns/request';
import { LabelPrinterChip } from '../pop-material-lot-label/label-printer';
import { blockedReasonOf, destinationOf, isReady, totalsOf, type ReturnLine } from './lines';
import type { ReturnWorkOrder, ReturnWorkOrderLot } from './queries';
import { ReturnLabels } from './return-labels';
import { useReturnWork } from './use-return-work';
import { useWorkOrderPick } from './use-work-order-pick';
import { PeriodField } from '../pop-work-history/period-field';
import { ShowAllToggle } from './find-by-wo';

const tp = messages.popWorkHistory.period;

const t = messages.materialReturn;
const stock = messages.popStockInquiry;

const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

const loadFailedText = (error: unknown): string =>
  isForbidden(toApiError(error)) ? t.pop.forbidden : t.findByWo.loadFailed;

const workOrderColumns = (before: number): PcColumn<ReturnWorkOrder>[] => [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => before + index + 1),
  pcTextColumn('workOrderNo', t.pc.workOrderNo, 156, (row) => row.workOrderNo),
  pcTextColumn(
    'line',
    t.pc.line,
    110,
    (row) => localName(row.lineName, row.lineNameVi) || stock.none,
  ),
  pcTextColumn('productCode', t.pc.productCode, 120, (row) => row.item.itemCode),
  pcTextColumn('productName', t.pc.productName, undefined, (row) => row.item.itemName),
  pcQtyColumn('lots', t.pc.returnableLots, 76, (row) => formatQty(row.returnableLotCount)),
  pcMidColumn('finalized', t.pc.finalized, 112, (row) =>
    row.finalized ? <span className="psi-warn">{t.pc.finalizedDone}</span> : null,
  ),
  pcMidColumn('lastIssuedAt', t.pc.lastIssuedAt, 104, (row) => shortAt(row.lastIssuedAt)),
];

export const PcMaterialReturn = () => {
  const work = useReturnWork();
  const { lines, selected, current, currentProblem, notice, workerNo } = work;
  const pick = useWorkOrderPick({ lines, onAdd: work.putLines, onError: work.setError });
  const isBusy = work.isBusy || pick.isAdding;
  const scanWords = messages.popUniform.scan;
  const searchRef = useRef<HTMLInputElement>(null);
  const qtyInputs = useRef(new Map<number, HTMLInputElement>());
  const [pane, setPane] = useState<'workOrders' | 'lines'>('workOrders');

  const workOrders = pick.workOrderRows;
  const lotRows = pick.lotRows ?? [];
  const pickableIds = lotRows.filter((lot) => !pick.isAdded(lot.lotId)).map((lot) => lot.lotId);
  const isAllOn = pickableIds.length > 0 && pickableIds.every((id) => pick.picked.has(id));

  const isIdle = !work.isBusy && work.labelLots === null;
  const scannedLotId = work.error === null ? (current?.lotId ?? null) : null;
  useEffect(() => {
    if (!isIdle || work.scanText !== '') return;
    const qtyInput = scannedLotId === null ? undefined : qtyInputs.current.get(scannedLotId);

    (qtyInput ?? searchRef.current)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isIdle]);

  const submitSearch = (): void => {
    if (work.scanText.trim() !== '') {
      work.submitScan(work.scanText);
      return;
    }
    void pick.workOrders.refetch();
    if (pick.workOrder !== null) void pick.lots.refetch();
  };

  const reset = (): void => {
    work.changeScan('');
    pick.setQuery('');
    pick.changeDates(null);
    pick.page.onPage(1);
    setPane('workOrders');
    searchRef.current?.focus();
  };

  const selectLine = (index: number): void => {
    const lotId = lines[index]?.lotId;

    work.select(index);
    setPane('lines');
    if (lotId !== undefined) qtyInputs.current.get(lotId)?.focus();
  };

  usePcShortcuts({ F8: submitSearch, F9: work.submit });
  usePcRowKeys({
    ids:
      pane === 'lines'
        ? lines.map((_line, index) => index)
        : workOrders.map((_row, index) => index),
    current:
      pane === 'lines'
        ? selected
        : workOrders.findIndex((row) => row.workOrderId === pick.workOrder?.workOrderId),
    onMove: (index) => {
      if (pane === 'lines') selectLine(index);
      else pick.choose(workOrders[index] ?? null);
    },
  });

  const toggleLot = (lot: ReturnWorkOrderLot): void => {
    if (!isBusy && !pick.isAdded(lot.lotId)) {
      pick.setLots([lot.lotId], !pick.picked.has(lot.lotId));
    }
  };

  const lineUnitOf = useLotUnits(lines);
  const lotUnitOf = useLotUnits(
    (pick.lotRows ?? []).map((lot) => ({ lotNo: lot.lotNo, itemId: lot.item.itemId })),
  );
  const lotColumns: PcColumn<ReturnWorkOrderLot>[] = [
    pcPickColumn({
      allLabel: t.pc.selectAll,
      isAllOn,
      onToggleAll:
        pickableIds.length === 0
          ? null
          : () => {
              pick.setLots(pickableIds, !isAllOn);
            },
      labelOf: (lot) => t.pc.selectLot(lot.lotNo),
      isOn: (lot) => pick.picked.has(lot.lotId),
      isLocked: isBusy,
      isPickable: (lot) => !pick.isAdded(lot.lotId),
      onToggle: toggleLot,
    }),
    pcTextColumn('itemCode', stock.columns.itemCode, 116, (lot) => lot.item.itemCode),
    pcTextColumn('itemName', stock.columns.itemName, undefined, (lot) => lot.item.itemName),
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 110,
      render: (lot) => <PcItemSpec spec={lot.item.itemSpec} />,
    },
    pcTextColumn('lotNo', t.findByWo.lotTable.lotNo, 324, (lot) =>
      withLotUnit(lot.lotNo, lotUnitOf({ lotNo: lot.lotNo, itemId: lot.item.itemId })),
    ),
    pcQtyColumn('returnable', t.pc.returnable, 78, (lot) => formatQty(lot.returnableQty)),
    pcQtyColumn('issueQty', t.pc.issueQty, 78, (lot) => formatQty(lot.issueQty)),
    pcMidColumn('uom', stock.columns.uom, 48, (lot) => lot.uom.uomCode),
    pcMidColumn('label', t.pc.label, 80, (lot) =>
      lot.labelUnprinted ? (
        <span className="psi-new">{t.pc.labelUnprinted}</span>
      ) : (
        t.pc.labelPrinted
      ),
    ),
  ];

  const lineColumns: PcColumn<ReturnLine>[] = [
    pcMidColumn('no', stock.columns.no, 44, (_line, index) => index + 1),
    pcTextColumn('itemCode', stock.columns.itemCode, 128, (line) => line.itemCode),
    pcTextColumn('itemName', stock.columns.itemName, undefined, (line) => line.itemName),
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 140,
      render: (line) => <PcItemSpec spec={line.itemSpec} />,
    },
    pcTextColumn('lotNo', t.pop.table.lotNo, 316, (line) =>
      withLotUnit(line.lotNo, lineUnitOf(line)),
    ),
    pcMidColumn('qty', t.pc.qty, 104, (line, index) => (
      <PcQtyInput
        label={t.pc.qtyOf(line.lotNo)}
        value={line.qtyText}
        allowsDecimal={!isCountUom(line.uomCode)}
        isInvalid={!isReady(line)}
        isLocked={isBusy}
        inputRef={(input) => {
          if (input === null) qtyInputs.current.delete(line.lotId);
          else qtyInputs.current.set(line.lotId, input);
        }}
        onFocus={() => {
          work.select(index);
          setPane('lines');
        }}
        onChange={(text) => {
          work.changeQtyAt(index, text);
        }}
        onEnter={() => {
          searchRef.current?.focus();
        }}
      />
    )),
    pcQtyColumn('left', t.pc.left, 84, (line) =>
      line.suggestedQty === null ? stock.none : formatQty(line.suggestedQty),
    ),
    pcQtyColumn('returnable', t.pc.returnable, 84, (line) => formatQty(line.returnableQty)),
    pcMidColumn('uom', stock.columns.uom, 52, (line) => line.uomCode),
    {
      key: 'destination',
      header: t.pc.destination,
      width: 230,
      title: (line) => line.issueWarehouse.warehouseName,
      render: (line) => {
        const destination = destinationOf(line, work.terminalWarehouseId);

        switch (destination.kind) {
          case 'staging':
            return t.pop.staging;
          case 'other':
            return (
              <span className="psi-warn">{t.pop.otherWarehouse(destination.warehouseName)}</span>
            );
          case 'stagingOf':
            return t.pop.stagingOf(destination.warehouseName);
        }
      },
    },
    pcTextColumn(
      'workOrder',
      t.pc.workOrder,
      156,
      (line) => pick.noOf(line.pickedWorkOrderId) ?? stock.none,
    ),
    pcMidColumn('remove', t.pc.remove, 52, (line, index) => (
      <button
        type="button"
        className="psi-icon-btn"
        aria-label={t.pop.table.remove(line.lotNo)}
        disabled={isBusy}
        onClick={(event) => {
          event.stopPropagation();
          work.remove(index);
        }}
      >
        <PuIcon name="x" />
      </button>
    )),
  ];

  const problem =
    work.error ??
    (current === null || currentProblem === null
      ? null
      : currentProblem === 'integer'
        ? t.pop.qtyInteger
        : t.pop.qtyOver(formatBaseQty(current.returnableQty, current.uomCode)));

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PopTopPrinter>
        <LabelPrinterChip printer={work.printer} isLocked={isBusy} />
      </PopTopPrinter>
      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="psi-body">
        <div className="psi-cond">
          <PcSearchField
            label={stock.search.label}
            placeholder={t.pc.scan}
            value={work.scanText}
            inputRef={searchRef}
            isLocked={work.isSubmitting || pick.isAdding}
            onChange={work.changeScan}
            onSubmit={submitSearch}
          />
          <label className="psi-cell">
            {t.pc.workOrder}
            <input
              type="text"
              className="psi-input psi-wo"
              autoComplete="off"
              placeholder={t.pc.workOrderSearch}
              value={pick.query}
              onChange={(event) => {
                pick.setQuery(event.target.value);
              }}
            />
          </label>
          <PeriodField
            label={tp.by.lastShipped}
            value={pick.dates}
            isLocked={isBusy}
            onChange={pick.changeDates}
            onAll={() => {
              pick.changeDates(null);
            }}
          />
          {problem === null ? null : (
            <span className="psi-note is-error" role="alert" title={problem}>
              {problem}
            </span>
          )}
          {work.missedCodes.length === 0 ? null : (
            <span className="psi-note is-error" role="alert">
              {scanWords.missed(work.missedCodes.length, work.missedCodes.join(', '))}{' '}
              <button type="button" className="psi-btn" onClick={work.dismissMissed}>
                {scanWords.dismissMissed}
              </button>
            </span>
          )}
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            isLocked={isBusy}
            onReset={reset}
            onSubmit={submitSearch}
          />
        </div>

        <PcSplit axis="y" name="material-return:lines">
          <PcSplit axis="x" name="material-return" className="is-return">
            <PcSection
              title={t.pc.workOrder}
              head={
                <>
                  {pick.workOrders.data === undefined ? null : (
                    <span className="psi-note">
                      {messages.screenPatterns.pageNav.total(
                        pick.workOrders.data.total,
                        pick.workOrders.data.isTotalCapped,
                      )}
                    </span>
                  )}
                  <ShowAllToggle showAll={pick.showAll} onShowAll={pick.setShowAll} />
                </>
              }
              pages={
                <PcPageNav of={pick.page} total={pick.workOrders.data?.total} isLocked={isBusy} />
              }
            >
              <PcGrid
                key={pick.page.page}
                label={t.pc.workOrder}
                storageKey="omf-mes:pop-pc:columns:material-return:work-orders"
                columns={workOrderColumns(rowsBefore(pick.page))}
                rows={workOrders}
                rowKey={(row) => String(row.workOrderId)}
                isCurrent={(row) => row.workOrderId === pick.workOrder?.workOrderId}
                revealKey={pick.workOrder?.workOrderId ?? null}
                isLoading={pick.workOrders.isPending}
                onRowClick={(row) => {
                  pick.choose(row);
                  setPane('workOrders');
                }}
                empty={
                  pick.workOrders.isError ? (
                    <PcLoadFailed
                      title={loadFailedText(pick.workOrders.error)}
                      retryLabel={t.pc.retry}
                      onRetry={() => void pick.workOrders.refetch()}
                    />
                  ) : pick.dates !== null ? (
                    tp.empty
                  ) : pick.query.trim() === '' ? (
                    pick.showAll ? (
                      t.findByWo.emptyWorkOrders
                    ) : (
                      t.findByWo.emptyFieldReturn
                    )
                  ) : pick.showAll ? (
                    t.findByWo.emptySearch(pick.query.trim())
                  ) : (
                    t.findByWo.emptySearchFieldReturn(pick.query.trim())
                  )
                }
              />
            </PcSection>

            <PcSection
              title={t.pc.lots}
              head={
                pick.workOrder === null ? null : (
                  <>
                    <span className="psi-note">{pick.workOrder.workOrderNo}</span>
                    {pick.workOrder.finalized ? (
                      <span className="psi-note" title={t.findByWo.finalizedNote}>
                        {t.findByWo.finalizedNote}
                      </span>
                    ) : null}
                  </>
                )
              }
              tools={
                <PcButton
                  disabled={pick.chosen.length === 0 || isBusy}
                  onClick={() => {
                    void pick.add();
                  }}
                >
                  {t.pc.addPicked}
                </PcButton>
              }
            >
              <PcGrid
                label={t.findByWo.lotTable.label}
                storageKey="omf-mes:pop-pc:columns:material-return:lots"
                columns={lotColumns}
                rows={lotRows}
                rowKey={(lot) => String(lot.lotId)}
                rowClass={(lot) =>
                  pick.isAdded(lot.lotId) ? 'is-fixed' : pick.picked.has(lot.lotId) && 'is-picked'
                }
                isLoading={
                  pick.workOrder !== null && pick.lotRows === undefined && !pick.lots.isError
                }
                onRowClick={toggleLot}
                empty={
                  pick.workOrder === null ? (
                    t.pc.awaitingWorkOrder
                  ) : pick.lots.isError ? (
                    <PcLoadFailed
                      title={loadFailedText(pick.lots.error)}
                      retryLabel={t.pc.retry}
                      onRetry={() => void pick.lots.refetch()}
                    />
                  ) : (
                    t.findByWo.emptyLots
                  )
                }
              />
            </PcSection>
          </PcSplit>

          <PcSection
            title={t.pc.lines}
            head={
              <>
                <span className="psi-note">
                  {lines.length === 0
                    ? t.pc.lineCount(0)
                    : t.pop.sum(lines.length, totalsOf(lines))}
                </span>
                {work.pendingCount > 0 ? (
                  <span className="psi-note is-error">{t.pop.pending(work.pendingCount)}</span>
                ) : null}
                {notice === null ? null : (
                  <span
                    className={notice.tone === 'bad' ? 'psi-note is-error' : 'psi-note'}
                    role="status"
                    title={notice.text}
                  >
                    {notice.text}
                  </span>
                )}
              </>
            }
            tools={
              <>
                {workerNo !== null &&
                (lines.length === 0 || work.isSubmittable || isBusy) ? null : (
                  <span className="psi-note">
                    {workerNo === null ? t.pop.block.worker : t.pop.block[blockedReasonOf(lines)]}
                  </span>
                )}
                <PcButton disabled={lines.length === 0 || isBusy} onClick={work.clearAll}>
                  {t.pop.clear}
                </PcButton>
                <PcButton
                  isPrimary
                  shortcut="F9"
                  disabled={!work.isSubmittable || isBusy}
                  onClick={work.submit}
                >
                  {work.isSubmitting ? t.pop.submitting : t.pop.submit(lines.length)}
                </PcButton>
              </>
            }
          >
            <PcGrid
              label={t.pop.table.label}
              storageKey="omf-mes:pop-pc:columns:material-return:lines"
              columns={lineColumns}
              rows={lines}
              rowKey={(line) => String(line.lotId)}
              isCurrent={(line) => line.lotId === current?.lotId}
              revealKey={current?.lotId ?? null}
              isLoading={false}
              onRowClick={(line) => {
                selectLine(lines.indexOf(line));
              }}
              empty={t.pc.emptyLines}
            />
          </PcSection>
        </PcSplit>
      </PuScreen>

      <ReturnLabels work={work} />
    </main>
  );
};
