import { messages } from '@omf-mes/i18n';

import { formatBaseQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { PopSelect } from '../../patterns/pop-select';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCount,
  PuEmpty,
  PuItemName,
  PuPlaceName,
  PuLotNo,
  PuNote,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuStack,
  PuTick,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelPrinterChip } from '../pop-material-lot-label/label-printer';
import {
  currentPlaceOf,
  placeNameOf,
  PRINTED_RECENT,
  type DirectRegistrationLot,
} from './direct-lots';
import { DirectReasonDialog } from './reason-dialog';
import { useDirectLotLabel, type DirectOrder } from './use-direct-lot-label';
import './uniform.css';

const t = messages.popDirectLotLabel;

const orderText = messages.popUniform.order;

const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

export const TouchDirectLotLabel = () => {
  const {
    plantId,
    workerNo,
    isWarehouseTerminal,
    warehouses,
    plantWarehouses,
    chosenWarehouseId,
    changeWarehouse,
    tab,
    chooseTab,
    isPrintedTab,
    unprintedCount,
    order,
    changeOrder,
    query,
    changeQuery,
    submitScan,
    isLooking,
    scanError,
    scanFilter,
    clearScanFilter,
    filter,
    current,
    rows,
    revealId,
    selected,
    chosen,
    allOn,
    toggle,
    selectAll,
    printer,
    isBusy,
    canPrint,
    progress,
    requestPrint,
    reasonDialog,
  } = useDirectLotLabel();

  const actionBar = (
    <PuActionBar
      label={t.bar.label}
      lead={
        <span className="pu-lead">
          {progress !== null
            ? t.bar.running(progress.done + 1, progress.total)
            : chosen[0] === undefined
              ? isPrintedTab
                ? t.bar.awaitingReprint
                : t.bar.awaiting
              : t.bar.picked(
                  chosen[0].item.itemName,
                  new Set(chosen.map((lot) => lot.item.itemId)).size - 1,
                  chosen.length,
                )}
        </span>
      }
    >
      <PuButton variant="primary" icon="print" disabled={!canPrint} onClick={requestPrint}>
        {isPrintedTab
          ? t.bar.reprint
          : chosen.length === 0
            ? t.bar.printNone
            : t.bar.print(chosen.length)}
      </PuButton>
    </PuActionBar>
  );

  const list = current.isError ? (
    <PuEmpty icon="bad" title={t.empty.loadFailedTitle} hint={t.empty.loadFailedBody}>
      <PuButton
        onClick={() => {
          void current.refetch();
        }}
      >
        {t.empty.retry}
      </PuButton>
    </PuEmpty>
  ) : current.isPending && plantId !== null ? null : rows.length > 0 ? (
    <PuScrollList
      className="table"
      key={`${tab}|${order}|${query}|${JSON.stringify(filter)}`}
      label={t.table.label}
      revealKey={revealId}
    >
      <DirectLotTable
        lots={rows}
        isPrinted={isPrintedTab}
        selected={selected}
        isLocked={isBusy}
        onToggle={toggle}
      />
    </PuScrollList>
  ) : query.trim() !== '' || scanFilter !== null || chosenWarehouseId !== null ? (
    <PuEmpty
      icon="search"
      title={t.empty.searchTitle(isPrintedTab ? t.tabs.printed : t.tabs.unprinted)}
      hint={t.empty.searchNone}
    />
  ) : isPrintedTab ? (
    <PuEmpty icon="print" title={t.empty.printedTitle} hint={t.empty.printedBody} />
  ) : (
    <PuEmpty icon="box" title={t.empty.unprintedTitle} hint={t.empty.unprintedBody} />
  );

  return (
    <main className="pop-ui pu-wh pdl-screen" aria-label={t.title}>
      <h1 className="pdl-title">{t.title}</h1>
      <PopTopPrinter>
        <LabelPrinterChip printer={printer} isLocked={isBusy} />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="pdl-body" actionBar={actionBar}>
        <PuStack fill>
          <div className="pdl-top">
            {isWarehouseTerminal ? null : (
              <div className="pdl-wh">
                <PopSelect
                  aria-label={t.warehouse.label}
                  placeholder={t.warehouse.all}
                  value={chosenWarehouseId === null ? null : String(chosenWarehouseId)}
                  disabled={isBusy || warehouses.isError}
                  options={[
                    { value: '', label: t.warehouse.all },
                    ...plantWarehouses.map((warehouse) => ({
                      value: String(warehouse.warehouseId),
                      label: `${warehouse.warehouseCode} ${warehouse.warehouseName}`,
                    })),
                  ]}
                  onChange={(value) => {
                    changeWarehouse(value === null || value === '' ? null : Number(value));
                  }}
                />
              </div>
            )}
            <div className="pdl-scan">
              <PuScanField
                bare
                label={t.search.label}
                value={query}
                pendingText={isLooking ? messages.popUniform.scan.checking : undefined}
                disabled={isBusy}
                error={scanError}
                manual={{ search: true }}
                onChange={changeQuery}
                onSubmit={(value) => {
                  void submitScan(value);
                }}
              >
                {scanFilter === null ? null : (
                  <PuNote
                    action={
                      <PuButton size="sm" onClick={clearScanFilter}>
                        {t.search.clearFilter}
                      </PuButton>
                    }
                  >
                    {scanFilter.kind === 'location'
                      ? t.search.locationFiltered(scanFilter.label)
                      : t.search.batchFiltered(scanFilter.batchNo)}
                  </PuNote>
                )}
                {query.trim() === '' ? null : (
                  <PuNote
                    action={
                      <PuButton
                        size="sm"
                        onClick={() => {
                          changeQuery('');
                        }}
                      >
                        {t.search.clearFilter}
                      </PuButton>
                    }
                  >
                    {t.search.filtered(query.trim())}
                  </PuNote>
                )}
              </PuScanField>
            </div>
          </div>

          <PuSection
            className="pdl-list"
            head={
              <PuSeg
                label={t.tabs.label}
                value={tab}
                options={(['UNPRINTED', 'PRINTED'] as const).map((each) => ({
                  value: each,
                  disabled: isBusy,
                  label:
                    each === 'UNPRINTED' ? (
                      <>
                        {t.tabs.unprinted}
                        <PuCount>{unprintedCount === null ? '?' : unprintedCount}</PuCount>
                      </>
                    ) : (
                      t.tabs.printed
                    ),
                }))}
                onChange={(next) => {
                  if (next !== tab) chooseTab(next);
                }}
              />
            }
            meta={
              <>
                <PuSeg<DirectOrder>
                  label={orderText.label}
                  value={order}
                  options={(['location', 'oldest', 'newest'] as const).map((each) => ({
                    value: each,
                    label: each === 'location' ? t.order.location : orderText[each],
                  }))}
                  onChange={changeOrder}
                />
                {isPrintedTab ? null : (
                  <PuButton
                    size="sm"
                    disabled={rows.length === 0 || allOn || isBusy}
                    onClick={() => {
                      selectAll(true);
                    }}
                  >
                    {t.bar.selectAll(rows.length)}
                  </PuButton>
                )}
                <PuButton
                  size="sm"
                  disabled={chosen.length === 0 || isBusy}
                  onClick={() => {
                    selectAll(false);
                  }}
                >
                  {t.bar.clearSelection}
                </PuButton>
              </>
            }
          >
            {isPrintedTab && current.data?.truncated === true ? (
              <PuNote>{t.search.recentOnly(PRINTED_RECENT)}</PuNote>
            ) : null}
            {!isPrintedTab && current.data?.truncated === true ? (
              <PuNote tone="warn">{t.search.cutOff(current.data.items.length)}</PuNote>
            ) : null}
            {list}
          </PuSection>
        </PuStack>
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

const DirectLotTable = ({
  lots,
  isPrinted,
  selected,
  isLocked,
  onToggle,
}: {
  lots: readonly DirectRegistrationLot[];
  isPrinted: boolean;
  selected: ReadonlySet<number>;
  isLocked: boolean;
  onToggle: (lotId: number) => void;
}) => (
  <div role="group" aria-label={t.table.label}>
    <table className="pu-table lg pick pdl-table">
      <colgroup>
        <col className="pdl-col-pick" />
        <col className="pdl-col-place" />
        <col />
        <col className="pdl-col-lot" />
        <col className="pdl-col-type" />
        <col className="pdl-col-qty" />
        <col className="pdl-col-time" />
        {isPrinted ? <col className="pdl-col-time" /> : null}
      </colgroup>
      <thead>
        <tr>
          <th>{t.table.select}</th>
          <th>{t.table.place}</th>
          <th>{t.table.item}</th>
          <th>{t.table.lotNo}</th>
          <th>{t.table.lotType}</th>
          <th>{t.table.qty}</th>
          <th>{t.table.postedAt}</th>
          {isPrinted ? <th>{t.table.lastIssuedAt}</th> : null}
        </tr>
      </thead>
      <tbody>
        {lots.map((lot) => {
          const isChecked = selected.has(lot.lotId);
          return (
            <tr
              key={lot.lotId}
              data-scroll-row={lot.lotId}
              className={isChecked ? 'is-on' : undefined}
              onClick={
                isLocked
                  ? undefined
                  : () => {
                      onToggle(lot.lotId);
                    }
              }
            >
              <td className="mid">
                <PuTick
                  checked={isChecked}
                  label={t.table.choose(lot.lotNo)}
                  disabled={isLocked}
                  onToggle={() => {
                    onToggle(lot.lotId);
                  }}
                />
              </td>
              <td title={currentPlaceOf(lot) ?? ''}>
                <PuPlaceName name={placeNameOf(lot) ?? '–'} />
              </td>
              <td>
                <PuItemName code={lot.item.itemCode} name={lot.item.itemName} />
              </td>
              <td>
                <PuLotNo lotNo={lot.lotNo} />
              </td>
              <td className="mid">{t.lotType[lot.lotTypeCode]}</td>
              <td className="num big">
                {formatBaseQty(lot.labelQty, lot.uomCode)}
                {lot.labelQtyChanged ? (
                  <div>
                    <PuChip tone="warn">{t.qtyChanged}</PuChip>
                  </div>
                ) : null}
              </td>
              <td className="mid sub">{shortAt(lot.postedAt)}</td>
              {isPrinted ? (
                <td className="mid sub">
                  {lot.labelIssue === null ? (
                    '–'
                  ) : (
                    <>
                      {shortAt(lot.labelIssue.lastIssuedAt)}
                      <div>{t.table.issueCountValue(lot.labelIssue.issueCount)}</div>
                    </>
                  )}
                </td>
              ) : null}
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
