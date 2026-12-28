import { messages } from '@omf-mes/i18n';
import { useEffect, useRef } from 'react';

import { formatBaseQty, formatQty, isCountUom } from '../../patterns/package-qty';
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
  pcQtyColumn,
  pcTextColumn,
  rowsBefore,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
  PcSplit,
} from '../../patterns/pop-pc';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PuScreen } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelPrinterChip } from '../pop-material-lot-label/label-printer';
import { LotSplitDialogs } from './dialogs';
import type { useLocationNames } from '../pop-location-label/use-location-names';
import { blockViewOf, locationNameOf, shortAt, subtractQty } from './model';
import type { ProductLotSplit, SplitLookupLocation } from './queries';
import { useLotSplit } from './use-lot-split';
import { PeriodField } from '../pop-work-history/period-field';

const tp = messages.popWorkHistory.period;

const t = messages.productLotSplit;
const stock = messages.popStockInquiry;

const labelStateOf = ({ parent, child }: ProductLotSplit['lastPrint']) => {
  if (parent === 'FAILED' || child === 'FAILED') {
    return (
      <span className="psi-bad">
        {parent !== 'FAILED'
          ? t.pc.childFailed
          : child !== 'FAILED'
            ? t.pc.parentFailed
            : t.pc.bothFailed}
      </span>
    );
  }

  return parent === 'NONE' || child === 'NONE' ? t.pc.notPrinted : t.pc.printed;
};

const queueColumnsOf = (
  nameOfLocation: ReturnType<typeof useLocationNames>,
  before: number,
): PcColumn<ProductLotSplit>[] => [
  pcMidColumn('no', stock.columns.no, 52, (_split, index) => before + index + 1),
  pcMidColumn('splitAt', t.pc.splitAt, 110, (split) => shortAt(split.splitAt)),
  pcMidColumn('label', t.pc.label, 116, (split) => labelStateOf(split.lastPrint)),
  pcTextColumn('itemCode', stock.columns.itemCode, 128, (split) => split.item.itemCode),
  pcTextColumn('itemName', stock.columns.itemName, undefined, (split) => split.item.itemName),
  {
    key: 'itemSpec',
    header: messages.common.itemSpec,
    width: 130,
    render: (split) => <PcItemSpec spec={split.item.itemSpec} />,
  },
  pcTextColumn('childLotNo', t.pc.childLotNo, 320, (split) => split.childLot.lotNo),
  pcQtyColumn('childQty', t.pc.newQty, 84, (split) => formatQty(split.childLot.qty)),
  pcTextColumn('parentLotNo', t.pc.parentLotNo, 300, (split) => split.parentLot.lotNo),
  pcQtyColumn('parentQty', t.pc.parentQty, 84, (split) => formatQty(split.parentLot.qty)),
  pcMidColumn('uom', stock.columns.uom, 52, (split) => split.item.uomCode),
  pcTextColumn('location', t.pc.locationName, 150, ({ location }) =>
    nameOfLocation(location.locationId, location.locationCode),
  ),
  pcMidColumn('worker', t.pc.worker, 84, (split) => split.splitWorkerNo ?? stock.none),
];

export const PcLotSplit = () => {
  const split = useLotSplit({ isPaged: true });
  const { lot, found, lotBlock, rejection, notice, outcome, location, uomCode, qty, isBusy } =
    split;
  const searchRef = useRef<HTMLInputElement>(null);
  const qtyRef = useRef<HTMLInputElement>(null);
  const isDialogOpen = split.done !== null || split.reprint.isOpen;
  const isQtyNext = split.canEnterQty && !isBusy;
  const shownQty = split.qtyProblem === null ? qty : null;
  const canReprint = split.selectedSplit !== null && split.workerNo !== null && !isBusy;
  const block = lotBlock === null ? rejection : blockViewOf(lotBlock.code, lotBlock.detail);
  const isWorkDone = lot === null && !isBusy && !isDialogOpen;

  useEffect(() => {
    if (split.scanText !== '') return;
    if (isQtyNext) qtyRef.current?.focus();
    else if (isWorkDone) searchRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 스캔을 입력하는 중에는 포커스를 옮기지 않는다
  }, [isQtyNext, isWorkDone]);

  const submit = (): void => {
    if (split.scanText.trim() === '') void split.queue.refetch();
    else split.submitScan(split.scanText);
  };

  usePcShortcuts({ F8: submit, F9: split.startSplit });
  usePcRowKeys({
    ids: split.splits.map((each) => each.productLotSplitId),
    current: split.selectedSplitId,
    onMove: split.selectSplit,
  });

  const locationColumns: PcColumn<SplitLookupLocation>[] = [
    pcMidColumn('pick', t.pc.pick, 50, (each) => (
      <input
        type="radio"
        className="psi-check"
        name="split-location"
        aria-label={t.pc.pickLocation(locationNameOf(each, split.nameOfLocation))}
        checked={each.locationId === split.locationId}
        disabled={!each.selectable || isBusy}
        onChange={() => {
          split.chooseLocation(each.locationId);
        }}
      />
    )),
    pcTextColumn('locationName', t.pc.locationName, undefined, (each) =>
      locationNameOf(each, split.nameOfLocation),
    ),
    pcQtyColumn('onHand', t.pc.onHand, 100, (each) => formatQty(each.onHandQty)),
    pcMidColumn('uom', stock.columns.uom, 60, () => uomCode),
    pcTextColumn('selectable', t.pc.selectable, 260, (each) =>
      each.blocked === null
        ? t.pc.canSplit
        : (t.location.blocked[each.blocked.code] ?? t.blocked.unknown.title),
    ),
    pcMidColumn('warehouse', t.pc.warehouse, 90, (each) => each.warehouseCode),
  ];

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PopTopPrinter>
        <LabelPrinterChip printer={split.printer} isLocked={isBusy} />
      </PopTopPrinter>
      <PopWorkerMissingBanner workerNo={split.workerNo} />

      <PuScreen className="psi-body">
        <div className="psi-cond">
          <PcSearchField
            label={t.pc.lotNo}
            placeholder={t.pc.scanPlaceholder}
            value={split.scanText}
            inputRef={searchRef}
            isLocked={split.isWriting}
            onChange={split.changeScan}
            onSubmit={submit}
          />
          <PeriodField
            label={tp.by.split}
            value={split.dates}
            isLocked={isBusy}
            onChange={split.changeDates}
            onAll={() => {
              split.changeDates(null);
            }}
          />
          {split.scanError === null ? null : (
            <span className="psi-note is-error" role="alert">
              {split.scanError}
            </span>
          )}
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            isLocked={isBusy}
            onReset={() => {
              split.changeDates(null);
              split.reset();
            }}
            onSubmit={submit}
          />
        </div>

        <PcSplit axis="y" name="lot-split" className="is-lot-split">
          <PcSplit axis="x" name="lot-split:lot" className="is-lot-split">
            <PcSection
              title={t.pc.lotTitle}
              head={
                lot === null ? null : (
                  <>
                    <span className="psi-note">{lot.lotNo}</span>
                    <span className="psi-note">{`${lot.itemCode} ${lot.itemName}`}</span>
                    <span className="psi-note">
                      <PcItemSpec spec={lot.itemSpec} />
                    </span>
                    {lot.workOrderNo === null ? null : (
                      <span className="psi-note">{lot.workOrderNo}</span>
                    )}
                    <span className="psi-note">
                      {t.pc.labelQty(formatBaseQty(lot.labelQty, lot.uomCode))}
                    </span>
                  </>
                )
              }
            >
              <PcGrid
                label={t.location.label}
                storageKey="omf-mes:pop-pc:columns:product-lot-split:locations"
                columns={locationColumns}
                rows={found?.locations ?? []}
                rowKey={(each) => String(each.locationId)}
                isCurrent={(each) => each.locationId === split.locationId}
                rowClass={(each) => !each.selectable && 'is-fixed'}
                isLoading={split.isLooking}
                onRowClick={(each) => {
                  if (each.selectable && !isBusy) split.chooseLocation(each.locationId);
                }}
                empty={found === null ? t.pc.awaitingLot : t.location.none}
              />
            </PcSection>

            <PcSection title={t.pc.qtyTitle}>
              <div className="psi-panel">
                <div className="psi-cell">
                  {t.pc.childQty}
                  <PcQtyInput
                    label={t.pc.childQty}
                    value={split.qtyText}
                    allowsDecimal={!isCountUom(uomCode)}
                    isInvalid={split.qtyProblem !== null}
                    isLocked={!split.canEnterQty || isBusy}
                    inputRef={qtyRef}
                    onChange={split.changeQty}
                    onEnter={split.startSplit}
                  />
                  {uomCode}
                </div>
                <div className="psi-halves" role="group" aria-label={t.preview.label}>
                  <div className="psi-half">
                    <span>{t.pc.parent}</span>
                    <b>
                      {lot === null || shownQty === null
                        ? '–'
                        : formatBaseQty(subtractQty(lot.labelQty, shownQty), lot.uomCode)}
                    </b>
                  </div>
                  <div className="psi-half is-new">
                    <span>{t.pc.child}</span>
                    <b>
                      {lot === null || shownQty === null
                        ? '–'
                        : formatBaseQty(shownQty, lot.uomCode)}
                    </b>
                  </div>
                </div>
                <div className="psi-tools">
                  <PcButton
                    isPrimary
                    shortcut="F9"
                    disabled={!split.canSplit}
                    onClick={split.startSplit}
                  >
                    {split.isSplitting ? t.bar.splitting : t.bar.split}
                  </PcButton>
                </div>
                {block !== null ? (
                  <p className="psi-message is-bad" role="alert">
                    {`${block.title}. ${block.body}`}
                  </p>
                ) : split.qtyProblem !== null && location !== null ? (
                  <p className="psi-message is-bad" role="alert">
                    {split.qtyProblem === 'integer'
                      ? t.qty.badInteger
                      : t.qty.bad(formatBaseQty(location.onHandQty, uomCode))}
                  </p>
                ) : notice !== null ? (
                  <p className={`psi-message is-${notice.tone}`} role="alert">
                    {notice.text}
                  </p>
                ) : outcome !== null ? (
                  <p className={`psi-message is-${outcome.tone}`} role="status">
                    {outcome.body === null ? outcome.title : `${outcome.title}. ${outcome.body}`}
                  </p>
                ) : (
                  <p className="psi-message">{split.workLead}</p>
                )}
                {outcome?.canRetryReport === true ? (
                  <div className="psi-tools">
                    <PcButton onClick={split.retryReport}>{t.queue.retry}</PcButton>
                  </div>
                ) : null}
              </div>
            </PcSection>
          </PcSplit>

          <PcSection
            title={t.pc.queueTitle}
            head={
              split.queueTotal === undefined ? null : (
                <span className="psi-note">{t.pc.rows(split.queueTotal)}</span>
              )
            }
            tools={
              <PcButton disabled={!canReprint} onClick={split.reprint.open}>
                {t.pc.reprint}
              </PcButton>
            }
            pages={<PcPageNav of={split.queuePage} total={split.queueTotal} isLocked={isBusy} />}
          >
            <PcGrid
              key={String(split.queuePage.page)}
              label={t.queue.label}
              storageKey="omf-mes:pop-pc:columns:product-lot-split:queue"
              columns={queueColumnsOf(split.nameOfLocation, rowsBefore(split.queuePage))}
              rows={split.splits}
              rowKey={(each) => String(each.productLotSplitId)}
              isCurrent={(each) => each.productLotSplitId === split.selectedSplitId}
              revealKey={split.selectedSplitId}
              isLoading={split.queue.isPending}
              onRowClick={(each) => {
                if (!isBusy) split.selectSplit(each.productLotSplitId);
              }}
              empty={
                split.queue.isError ? (
                  <PcLoadFailed
                    title={t.queue.loadFailedTitle}
                    retryLabel={t.queue.retry}
                    onRetry={() => void split.queue.refetch()}
                  />
                ) : split.dates === null ? (
                  t.queue.emptyTitle
                ) : (
                  tp.empty
                )
              }
            />
          </PcSection>
        </PcSplit>
      </PuScreen>

      <LotSplitDialogs split={split} />
    </main>
  );
};
