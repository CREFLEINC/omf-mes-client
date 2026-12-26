import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import { listDateTimeText } from '../../patterns/pop-list-order';
import {
  PcButton,
  PcChoices,
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcPageNav,
  PcSearchField,
  PcSearchTools,
  PcSection,
  PcSplit,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  rowsBefore,
  usePaused,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
} from '../../patterns/pop-pc';
import { PuScreen, type PuChipTone } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { oqcInspectionKeys } from '../oqc-inspection/queries';
import { lotOverviewOf } from '../oqc-inspection/shipment-oqc';
import { toStatusBadge } from '../oqc-inspection/status-badge';
import type { InspectionQueueRow } from '../oqc-inspection/types';
import { PopConfirmDialog } from './judgment';
import { PopLotCancelDialog } from './lot-cancel';
import { lotNoOfRequest } from './lot-model';
import { PopLotOqcConfirm, judgmentName } from './lot-oqc';
import { lotOqcKeys } from './lot-queries';
import { PopLotRemovalDialog } from './lot-removal-dialog';
import { PcLotWork } from './pc-lot-work';
import { JUDGMENT_CLASS, hasDraftEntry } from './pc-parts';
import { PcRequestWork } from './pc-request-work';
import { PcShipmentWork } from './pc-shipment-work';
import { shipmentStateChip } from './queue-list';
import { usePagedQueue, type QueueView } from './queues';
import { PopSerialDialog } from './serial-step';
import { useOqcWork, type OqcWork } from './use-oqc-work';
import './uniform.css';
import './pc.css';

const t = messages.popOqcInspection;
const lotText = messages.popLotOqc;
const stock = messages.popStockInquiry;
const TITLE = messages.popChrome.nav.screens.oqcInspection;

const ROW_PAUSE_MS = 120;

const VIEWS: readonly QueueView[] = ['pending', 'done'];
const VIEW_NAMES: Record<QueueView, string> = {
  pending: t.queue.heading,
  done: t.queue.doneHeading,
};

const TONE_CLASS: Partial<Record<PuChipTone, string>> = {
  bad: 'psi-bad',
  warn: 'psi-warn',
  info: 'psi-new',
};

const judgmentCell = (row: InspectionQueueRow) => {
  const overview = lotOverviewOf(row);

  if (overview !== null) {
    const state = shipmentStateChip(row.statusCode, overview);

    return <span className={TONE_CLASS[state.tone]}>{state.text}</span>;
  }
  if (row.lotOqcJudgmentCode === undefined) return stock.none;

  return (
    <span className={JUDGMENT_CLASS[row.lotOqcJudgmentCode]}>
      {judgmentName(row.lotOqcJudgmentCode)}
    </span>
  );
};

const queueColumns = (uomOf: OqcWork['uomOf'], before: number): PcColumn<InspectionQueueRow>[] => [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => before + index + 1),
  pcMidColumn('status', t.pc.status, 84, (row) => toStatusBadge(row.statusCode).label),
  pcMidColumn('judgment', messages.oqcInspection.shipment.queue.judgmentColumn, 100, judgmentCell),
  pcTextColumn(
    'itemCode',
    stock.columns.itemCode,
    130,
    (row) => row.itemCode ?? t.detail.idValue(row.itemId),
  ),
  pcTextColumn('itemName', stock.columns.itemName, undefined, (row) => row.itemName ?? stock.none),
  {
    key: 'itemSpec',
    header: messages.common.itemSpec,
    width: 150,
    render: (row) => <PcItemSpec of={{ itemCode: row.itemCode }} />,
  },
  pcQtyColumn('qty', t.queue.columns.qty, 90, (row) =>
    formatQty(lotOverviewOf(row) === null ? row.targetQty : (row.pickedQty ?? 0)),
  ),
  pcMidColumn('uom', stock.columns.uom, 54, (row) => row.uomCode ?? uomOf(row.uomId) ?? stock.none),
  pcQtyColumn('lots', t.pc.lots, 56, (row) =>
    row.pickedLotCount === undefined ? stock.none : formatQty(row.pickedLotCount),
  ),
  pcTextColumn('lotNo', stock.detail.lotNo, 240, (row) => lotNoOfRequest(row) ?? stock.none),
  pcTextColumn(
    'shipmentRequestNo',
    t.shipment.refs.shipmentRequest,
    160,
    (row) => row.shipmentRequestNo ?? stock.none,
  ),
  pcMidColumn(
    'requestedAt',
    t.shipment.refs.requestedAt,
    140,
    (row) => listDateTimeText(row.requestedAt) ?? stock.none,
  ),
  pcTextColumn('requestNo', t.shipment.refs.request, 170, (row) => row.inspectionRequestNo),
];

const hasEntryOf = ({ lot, lotMode, isNewFlow, shipmentForm, editable, ...work }: OqcWork) => {
  if (lotMode) {
    return lot.judgment !== null || lot.defectRows.length > 0 || hasDraftEntry(lot.itemForm.drafts);
  }
  if (isNewFlow) {
    return (
      shipmentForm.entryOpen &&
      (shipmentForm.judgment !== null ||
        shipmentForm.serialRows.length > 0 ||
        hasDraftEntry(shipmentForm.measurements.drafts))
    );
  }

  return (
    editable &&
    (work.judgment !== '' ||
      work.serialRows.length > 0 ||
      Object.values(work.draft).some((value) => value.trim() !== ''))
  );
};

const entryKeyOf = ({ lot, lotMode, isNewFlow, shipmentForm, selectedId }: OqcWork) => {
  if (lotMode) return lot.open && lot.itemForm.rows.length > 0 ? `lot:${lot.lotNo ?? ''}` : null;

  return isNewFlow && shipmentForm.entryOpen && shipmentForm.measurements.rows.length > 0
    ? `request:${String(selectedId)}`
    : null;
};

const SavedLot = ({ lot }: { lot: OqcWork['lot'] }) => {
  const { saved, cancel } = lot;
  if (saved === null) return null;
  const text = [lotText.saved[saved.judgment](saved.itemName), ...saved.notes].join('. ');
  const target = saved.cancelTarget;

  return (
    <>
      <span className="psi-note" role="status" title={text}>
        {text}
      </span>
      {target === null ? null : (
        <PcButton
          disabled={lot.busy || !cancel.available}
          onClick={() => {
            cancel.ask(target);
          }}
        >
          {lotText.cancel.button}
        </PcButton>
      )}
    </>
  );
};

export const PcOqcInspection = () => {
  const queryClient = useQueryClient();
  const [scanText, setScanText] = useState('');
  const [movingId, setMovingId] = useState<number | null>(null);
  const queue = usePagedQueue(() => {
    setMovingId(null);
    work.closeRequest();
  });
  const { view, rows, viewCount } = queue;
  const work = useOqcWork({ isCheckedPerItem: true, queue });
  const { lot, lotMode, isNewFlow, shipmentForm, save, judgmentState } = work;
  const settledId = usePaused(movingId, ROW_PAUSE_MS);
  const isScanned = useRef(false);
  const workRef = useRef<HTMLDivElement>(null);

  const isBusy = save.isSaving || lot.busy || shipmentForm.save.isSaving;
  const currentId = movingId ?? work.currentRowId;
  const hasEntry = hasEntryOf(work);

  const openRow = (id: number): void => {
    setMovingId(null);
    isScanned.current = false;
    if (!isBusy && id !== work.currentRowId) work.selectRow(id);
  };

  useEffect(() => {
    if (movingId !== null && settledId === movingId) openRow(movingId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settledId, movingId]);

  const entryKey = entryKeyOf(work);
  useEffect(() => {
    if (entryKey === null || !isScanned.current) return;
    isScanned.current = false;
    workRef.current?.querySelector<HTMLInputElement>('.oqc-pc-items input:not(:disabled)')?.focus();
  }, [entryKey]);

  const refresh = (): void => {
    void queryClient.invalidateQueries({
      queryKey: hasEntry ? oqcInspectionKeys.queues() : oqcInspectionKeys.all,
    });
    if (!hasEntry) void queryClient.invalidateQueries({ queryKey: lotOqcKeys.lookups() });
  };

  const submitScan = (): void => {
    const lotNo = scanText.trim();
    if (lotNo === '') {
      refresh();
      return;
    }
    if (isBusy || !lot.online) return;
    setScanText('');
    setMovingId(null);
    isScanned.current = true;
    lot.find(lotNo);
  };

  const submit = (): void => {
    if (isBusy) return;
    if (lotMode) lot.submit();
    else if (isNewFlow) {
      if (shipmentForm.entryOpen) shipmentForm.submit();
    } else if (!work.showResult) judgmentState.submit();
  };

  const reset = (): void => {
    setScanText('');
    setMovingId(null);
    lot.close();
    if (work.selectedId !== null) work.selectRow(work.selectedId);
  };

  usePcShortcuts({ F8: submitScan, F9: submit });
  usePcRowKeys({
    ids: hasEntry || isBusy ? [] : rows.map((row) => row.inspectionRequestId),
    current: currentId,
    onMove: setMovingId,
  });

  const hasLotWork = lotMode && (lot.lookup !== null || lot.lookupLoading);
  const scanProblem = !lot.online
    ? lotText.bar.offline
    : lot.lotMissing
      ? lotText.scan.notFound
      : lot.lookupFailed
        ? lotText.scan.loadFailed
        : null;
  const detail = work.detail.data;

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={TITLE}>
      <h1 className="psi-title">{TITLE}</h1>
      <PopWorkerMissingBanner workerNo={work.workerNo} />

      <PuScreen className="psi-body">
        <div className="psi-cond">
          <PcChoices
            label={t.queue.viewLabel}
            value={view}
            options={VIEWS.map((value) => ({
              value,
              text:
                viewCount === null
                  ? VIEW_NAMES[value]
                  : `${VIEW_NAMES[value]} ${formatQty(viewCount[value])}`,
            }))}
            isLocked={isBusy}
            onChange={(next) => {
              setMovingId(null);
              work.changeView(next);
            }}
          />
          <PcSearchField
            label={lotText.scan.label}
            placeholder={t.pc.scan}
            value={scanText}
            isLocked={isBusy}
            onChange={setScanText}
            onSubmit={submitScan}
          />
          {scanProblem === null ? null : (
            <span className="psi-note is-error" role="alert" title={scanProblem}>
              {scanProblem}
            </span>
          )}
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            isLocked={isBusy}
            onReset={reset}
            onSubmit={submitScan}
          />
        </div>

        <PcSplit axis="y" name="oqc-inspection" className="is-oqc">
          <PcSection
            title={VIEW_NAMES[view]}
            pages={
              <PcPageNav
                of={queue.page}
                total={viewCount?.[view]}
                isLocked={isBusy || (hasEntry && !lotMode)}
              />
            }
          >
            <PcGrid
              key={`${view}-${String(queue.page.page)}`}
              label={t.queue.listName}
              storageKey="omf-mes:pop-pc:columns:oqc-queue"
              columns={queueColumns(work.uomOf, rowsBefore(queue.page))}
              rows={rows}
              rowKey={(row) => String(row.inspectionRequestId)}
              isCurrent={(row) => row.inspectionRequestId === currentId}
              revealKey={currentId}
              isLoading={queue.isLoading}
              onRowClick={(row) => {
                openRow(row.inspectionRequestId);
              }}
              empty={
                queue.isError ? (
                  <PcLoadFailed
                    title={t.pc.queueFailed}
                    retryLabel={t.pc.retry}
                    onRetry={queue.retry}
                  />
                ) : view === 'pending' ? (
                  t.queue.empty
                ) : (
                  t.queue.doneEmpty
                )
              }
            />
          </PcSection>

          <div ref={workRef} className="oqc-pc-pane">
            {hasLotWork ? (
              <PcLotWork form={lot} />
            ) : lotMode || work.selectedId === null ? (
              <PcSection title={t.result.resultTitle} head={<SavedLot lot={lot} />}>
                <div className="psi-grid-empty oqc-pc-empty">{t.pc.awaiting}</div>
              </PcSection>
            ) : isNewFlow ? (
              <PcShipmentWork key={work.selectedId} form={shipmentForm} uomCode={work.uomCode} />
            ) : (
              <PcRequestWork
                key={work.selectedId}
                work={work}
                itemName={rows.find((row) => row.inspectionRequestId === work.selectedId)?.itemName}
              />
            )}
          </div>
        </PcSplit>
      </PuScreen>

      {lotMode && <PopLotOqcConfirm form={lot} />}
      {lotMode && <PopLotRemovalDialog form={lot} hasPad={false} />}
      <PopLotCancelDialog form={lot.cancel} />

      {isNewFlow &&
        shipmentForm.entryOpen &&
        shipmentForm.serialOpen &&
        shipmentForm.request !== undefined && (
          <PopSerialDialog
            inspectionRequestId={shipmentForm.request.inspectionRequestId}
            itemId={shipmentForm.request.itemId}
            rows={shipmentForm.serialRows}
            onChange={shipmentForm.setSerialRows}
            disabled={shipmentForm.save.isSaving}
            onClose={() => {
              shipmentForm.setSerialOpen(false);
            }}
          />
        )}

      {!isNewFlow && work.selectedId !== null && detail !== undefined && (
        <>
          {work.serialOpen && (
            <PopSerialDialog
              inspectionRequestId={work.selectedId}
              itemId={detail.itemId}
              rows={work.serialRows}
              onChange={work.setSerialRows}
              serverError={save.fieldErrors.serials}
              disabled={save.isSaving}
              onClose={() => {
                work.setSerialOpen(false);
              }}
            />
          )}
          {judgmentState.openedAt !== null && (
            <PopConfirmDialog
              inspectionRequestNo={detail.inspectionRequestNo}
              judgmentOptions={work.judgmentOptions}
              judgment={work.judgment}
              inspectedQty={work.inspectedQty}
              uom={work.uomCode}
              preview={judgmentState.preview}
              hasLot={detail.lotId !== null}
              serialSummary={
                work.isShipment ? t.serial.count(work.serialRows.length, work.ngSerials) : undefined
              }
              saveError={save.error}
              onReload={() => void work.rounds.refetch()}
              isSaving={save.isSaving}
              onClose={judgmentState.closeDialog}
              onConfirm={work.confirmSave}
            />
          )}
        </>
      )}
    </main>
  );
};
