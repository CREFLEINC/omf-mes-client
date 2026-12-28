import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef } from 'react';

import { formatBaseQty, isCountUom } from '../../patterns/package-qty';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuBigQty,
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuIcon,
  PuKeypad,
  PuNote,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  PuTiles,
  applyKeypadKey,
  puCx,
  puPadInputProps,
  type PuKey,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelPrinterChip } from '../pop-material-lot-label/label-printer';
import type { useLocationNames } from '../pop-location-label/use-location-names';
import { LotSplitDialogs } from './dialogs';
import {
  blockViewOf,
  failedLabelOf,
  locationNameOf,
  selectableLocations,
  shortAt,
  subtractQty,
  type BlockView,
} from './model';
import type { ProductLotSplit, SplitLookup, useSplitQueue } from './queries';
import { useLotSplit } from './use-lot-split';
import './uniform.css';

const t = messages.productLotSplit;

export const TouchLotSplit = () => {
  const split = useLotSplit();
  const {
    workerNo,
    isBusy,
    found,
    lot,
    lotBlock,
    rejection,
    notice,
    outcome,
    location,
    locationId,
    uomCode,
    qtyText,
    changeQty,
    qty,
    qtyProblem,
    canEnterQty,
    canSplit,
    selectedSplitId,
    selectedSplit,
  } = split;

  const scanRef = useRef<HTMLInputElement>(null);

  const isDialogOpen = split.done !== null || split.reprint.isOpen;
  useEffect(() => {
    if (!isBusy && !isDialogOpen) scanRef.current?.focus();
  }, [isBusy, isDialogOpen]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const settle = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        const field = scanRef.current;
        if (field === null || field.disabled) return;
        if (document.querySelector('[role="dialog"]') !== null) return;
        const active = document.activeElement;
        const typing =
          active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement ||
          active instanceof HTMLSelectElement ||
          (active instanceof HTMLElement && active.isContentEditable);
        if (!typing) field.focus();
      }, 0);
    };
    document.addEventListener('focusout', settle);
    document.addEventListener('click', settle);
    return () => {
      if (timer !== null) clearTimeout(timer);
      document.removeEventListener('focusout', settle);
      document.removeEventListener('click', settle);
    };
  }, []);

  const pressQtyKey = (key: PuKey): void => {
    changeQty(applyKeypadKey(qtyText, key, { decimal: !isCountUom(uomCode) }));
  };
  const clearQty = (): void => {
    changeQty('');
  };

  const actionBar = (
    <PuActionBar label={t.bar.label} lead={<span className="pu-lead">{split.leadText}</span>}>
      {selectedSplit === null ? (
        <PuButton variant="primary" icon="print" disabled={!canSplit} onClick={split.startSplit}>
          {split.isSplitting
            ? t.bar.splitting
            : canSplit && qty !== null
              ? t.bar.splitQty(formatBaseQty(qty, uomCode))
              : t.bar.split}
        </PuButton>
      ) : (
        <PuButton
          variant="primary"
          icon="print"
          disabled={workerNo === null || isBusy}
          onClick={split.reprint.open}
        >
          {t.bar.reprint}
        </PuButton>
      )}
    </PuActionBar>
  );

  return (
    <main className="pop-ui pu-wh pls-screen" aria-label={t.title}>
      <h1 className="pls-title">{t.title}</h1>
      <PopTopPrinter>
        <LabelPrinterChip printer={split.printer} isLocked={isBusy} />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="pls-body" actionBar={actionBar}>
        <PuCols variant="lk">
          <QueueSection
            query={split.queue}
            splits={split.splits}
            freshSplitId={split.freshSplitId}
            selectedSplitId={selectedSplitId}
            isLocked={isBusy}
            onSelect={(id) => {
              split.selectSplit((current) => (current === id ? null : id));
            }}
          />

          <PuSection label={t.work.title} className="pls-work" bodyClassName="pls-work-body">
            <PuScanField
              bare
              label={t.work.scanLabel}
              value={split.scanText}
              done={found !== null}
              error={split.scanError}
              pendingText={split.isLooking ? messages.popUniform.scan.checking : undefined}
              disabled={split.isWriting}
              manual={{ label: t.work.manualLabel }}
              inputRef={scanRef}
              onChange={split.changeScan}
              onSubmit={split.submitScan}
            />
            {split.isLooking ? <PuNote live>{t.work.looking}</PuNote> : null}
            {notice === null ? null : <PuNote tone={notice.tone}>{notice.text}</PuNote>}
            {outcome === null ? null : (
              <PuNote
                tone={outcome.tone}
                live
                action={
                  outcome.canRetryReport ? (
                    <PuButton size="sm" onClick={split.retryReport}>
                      {t.queue.retry}
                    </PuButton>
                  ) : undefined
                }
              >
                <b>{outcome.title}</b>
                {outcome.body === null ? null : ` ${outcome.body}`}
              </PuNote>
            )}
            {lotBlock === null ? null : (
              <BlockNote view={blockViewOf(lotBlock.code, lotBlock.detail)} />
            )}
            {rejection === null ? null : <BlockNote view={rejection} />}
            {lot === null || found === null ? (
              found === null && outcome === null && notice === null && !split.isLooking ? (
                <PuNote>{t.work.idleHint}</PuNote>
              ) : null
            ) : (
              <>
                <LotInfo lookup={found} />
                {lotBlock === null ? (
                  <div
                    className="pls-inputs"
                    onMouseDown={(event) => {
                      event.preventDefault();
                    }}
                  >
                    <SplitPlan
                      lookup={found}
                      locationId={locationId}
                      qty={qtyProblem === null ? qty : null}
                      isLocked={isBusy}
                      nameOfLocation={split.nameOfLocation}
                      onLocation={split.chooseLocation}
                    />
                  </div>
                ) : null}
              </>
            )}
          </PuSection>

          <PuSection title={t.qty.title} meta={t.preview.child} className="pls-qty" split>
            {canEnterQty && lot !== null && location !== null ? (
              <div className="pls-qty-main">
                <PuBigQty
                  unit={lot.uomCode ?? ''}
                  value={qtyText}
                  aria-label={t.qty.label}
                  target
                  need={qtyText === '' || qtyProblem !== null}
                  {...puPadInputProps({
                    onKey: pressQtyKey,
                    onClearAll: clearQty,
                    disabled: isBusy,
                  })}
                />
                <span className="pls-qty-hint">
                  {t.qty.here(formatBaseQty(location.onHandQty, lot.uomCode))}
                </span>
                {qtyProblem === null ? null : (
                  <PuNote tone="bad">
                    <b>{t.qty.badTitle}</b>{' '}
                    {qtyProblem === 'integer'
                      ? t.qty.badInteger
                      : t.qty.bad(formatBaseQty(location.onHandQty, lot.uomCode))}
                  </PuNote>
                )}
              </div>
            ) : (
              <PuNote>{t.qty.awaiting}</PuNote>
            )}
            <div
              onMouseDown={(event) => {
                event.preventDefault();
              }}
            >
              <PuKeypad
                targetLabel={canEnterQty ? t.qty.label : null}
                showTarget={false}
                decimal={!isCountUom(uomCode)}
                disabled={isBusy}
                onKey={pressQtyKey}
                onClearAll={clearQty}
              />
            </div>
          </PuSection>
        </PuCols>
      </PuScreen>

      <LotSplitDialogs split={split} />
    </main>
  );
};

const BlockNote = ({ view }: { view: BlockView }) => (
  <PuNote tone="bad">
    <b>{view.title}</b> {view.body}
  </PuNote>
);

const LotInfo = ({ lookup }: { lookup: SplitLookup }) => {
  const { lot, blocked } = lookup;
  const state = lot.statusCode === 'NORMAL' ? undefined : t.lot.statuses[lot.statusCode];

  return (
    <div className="pls-lot" role="group" aria-label={t.lot.label}>
      <div className="pls-lot-main">
        <b className="pls-lot-item">{lot.itemName}</b>
        <span className="pls-lot-line">
          <span>{lot.itemCode}</span>
          <span>{lot.workOrderNo}</span>
          {state === undefined ? null : (
            <PuChip tone={lot.statusCode === 'INSPECTION_PENDING' ? 'info' : 'warn'}>
              {state}
            </PuChip>
          )}
          {blocked?.code === 'LOT_SPLIT_UNCONFIRMED' ? (
            <PuChip tone="info">{t.lot.queued}</PuChip>
          ) : null}
          {blocked?.code === 'LOT_ALREADY_RESERVED' && blocked.detail !== null ? (
            <PuChip tone="warn">{blocked.detail}</PuChip>
          ) : null}
        </span>
        <span className="pls-lotno">{lot.lotNo}</span>
      </div>
      <div className="pls-lot-qty">
        <span>{t.lot.labelQty}</span>
        <b>{formatBaseQty(lot.labelQty, lot.uomCode)}</b>
      </div>
    </div>
  );
};

const SplitPlan = ({
  lookup,
  locationId,
  qty,
  isLocked,
  nameOfLocation,
  onLocation,
}: {
  lookup: SplitLookup;
  locationId: number | null;
  qty: number | null;
  isLocked: boolean;
  nameOfLocation: ReturnType<typeof useLocationNames>;
  onLocation: (locationId: number) => void;
}) => {
  const { lot, locations } = lookup;
  const selectableCount = selectableLocations(locations).length;

  return (
    <>
      <h2 className="pls-step">{t.location.label}</h2>
      {selectableCount > 1 ? (
        <PuNote>
          {t.location.many(selectableCount, formatBaseQty(lot.labelQty, lot.uomCode))}
        </PuNote>
      ) : null}
      {locations.length === 0 ? (
        <PuNote tone="warn">{t.location.none}</PuNote>
      ) : (
        <PuTiles
          label={t.location.label}
          cols={2}
          value={locationId === null ? null : String(locationId)}
          disabled={isLocked}
          options={locations.map((each) => {
            const reason =
              each.blocked === null ? undefined : t.location.blocked[each.blocked.code];
            return {
              value: String(each.locationId),
              disabled: !each.selectable,
              label: (
                <span className="pls-tile">
                  <span className="pls-tile-name">
                    <b>{locationNameOf(each, nameOfLocation)}</b>
                    <span>{t.location.warehouse(each.warehouseCode)}</span>
                    {reason === undefined ||
                    reason === locationNameOf(each, nameOfLocation) ? null : (
                      <span className="pls-tile-why">{reason}</span>
                    )}
                  </span>
                  <b>{formatBaseQty(each.onHandQty, lot.uomCode)}</b>
                </span>
              ),
            };
          })}
          onChange={(value) => {
            onLocation(Number(value));
          }}
        />
      )}

      {locationId === null ? null : (
        <>
          <h2 className="pls-step">{t.preview.label}</h2>
          <div className="pls-split" role="group" aria-label={t.preview.label}>
            <div className="pls-half">
              <span>{t.preview.parent}</span>
              <b>
                {qty === null ? '–' : formatBaseQty(subtractQty(lot.labelQty, qty), lot.uomCode)}
              </b>
              <span>{t.preview.parentAction}</span>
            </div>
            <PuIcon name="chevr" />
            <div className="pls-half is-new">
              <span>{t.preview.child}</span>
              <b>{qty === null ? '–' : formatBaseQty(qty, lot.uomCode)}</b>
              <span>{t.preview.childAction}</span>
            </div>
          </div>
        </>
      )}
    </>
  );
};

const QueueSection = ({
  query,
  splits,
  freshSplitId,
  selectedSplitId,
  isLocked,
  onSelect,
}: {
  query: ReturnType<typeof useSplitQueue>;
  splits: readonly ProductLotSplit[];
  freshSplitId: number | null;
  selectedSplitId: number | null;
  isLocked: boolean;
  onSelect: (productLotSplitId: number) => void;
}) => {
  const titleId = useId();
  const count = query.data?.unconfirmedCount;

  return (
    <PuSection
      title={t.queue.title}
      labelId={titleId}
      className="pls-queue"
      bodyClassName="pls-queue-body"
      meta={count === undefined ? undefined : t.queue.waiting(count)}
    >
      {query.isError ? (
        <PuEmpty icon="bad" title={t.queue.loadFailedTitle} hint={t.queue.loadFailedBody}>
          <PuButton
            onClick={() => {
              void query.refetch();
            }}
          >
            {t.queue.retry}
          </PuButton>
        </PuEmpty>
      ) : query.isPending ? null : splits.length === 0 ? (
        <PuEmpty icon="ok" title={t.queue.emptyTitle} hint={t.queue.emptyBody} />
      ) : (
        <PuScrollList label={t.queue.label} total={count} revealKey={freshSplitId}>
          <ul className="pu-list pls-splits" role="radiogroup" aria-label={t.queue.label}>
            {splits.map((split) => (
              <li key={split.productLotSplitId} data-scroll-row={split.productLotSplitId}>
                <SplitCard
                  split={split}
                  isFresh={split.productLotSplitId === freshSplitId}
                  isOn={split.productLotSplitId === selectedSplitId}
                  isLocked={isLocked}
                  onSelect={onSelect}
                />
              </li>
            ))}
          </ul>
        </PuScrollList>
      )}
    </PuSection>
  );
};

const SplitCard = ({
  split,
  isFresh,
  isOn,
  isLocked,
  onSelect,
}: {
  split: ProductLotSplit;
  isFresh: boolean;
  isOn: boolean;
  isLocked: boolean;
  onSelect: (productLotSplitId: number) => void;
}) => {
  const failed = failedLabelOf(split.lastPrint);

  return (
    <button
      type="button"
      role="radio"
      className={puCx('pu-item pls-card', isOn && 'is-selected')}
      aria-checked={isOn}
      aria-label={t.queue.choose(split.parentLot.lotNo)}
      title={`${split.parentLot.lotNo} ${split.childLot.lotNo}`}
      disabled={isLocked}
      onClick={() => {
        onSelect(split.productLotSplitId);
      }}
    >
      <span className="pls-card-line">
        <b className="name">{split.item.itemName ?? split.item.itemCode}</b>
        {isFresh ? <PuChip tone="info">{t.queue.newTag}</PuChip> : null}
      </span>
      {failed === null ? null : <span className="pls-card-failed">{failed}</span>}
      <span>{split.parentLot.lotNo}</span>
      <span className="pls-card-line">
        <span>{shortAt(split.splitAt)}</span>
        <span>
          {t.queue.parentQty} <b>{formatBaseQty(split.parentLot.qty, null)}</b> {t.preview.child}{' '}
          <b>{formatBaseQty(split.childLot.qty, null)}</b>
        </span>
      </span>
    </button>
  );
};
