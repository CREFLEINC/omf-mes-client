import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { formatBaseQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { usePopIdentity } from '../../patterns/pop-identity';
import { sortByTime, type ListOrder } from '../../patterns/pop-list-order';
import { PopSelect } from '../../patterns/pop-select';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCount,
  PuDialog,
  PuEmpty,
  PuItemName,
  PuLotNo,
  PuNote,
  PuPlaceName,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuStack,
  PuTick,
  puToast,
  type PuToastTone,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import {
  choosePrinter,
  rememberPrinterName,
  storedPrinterName,
} from '../pop-material-lot-label/printer-choice';
import {
  usePrinters,
  useReissueReasons,
  useShellSelectsPrinter,
} from '../pop-material-lot-label/queries';
import { ReasonPicker } from '../pop-material-lot-label/reason-picker';
import { useWarehouses } from '../pop-stock-inquiry/queries';
import {
  byLocation,
  currentPlaceOf,
  placeViewOf,
  findDirectLot,
  findLocation,
  hasBatch,
  matchesDirectLot,
  needsReissueReason,
  PRINTED_RECENT,
  useDirectRegistrationLots,
  type DirectLotFilter,
  type DirectRegistrationLot,
  type FoundLot,
  type LabelState,
} from './direct-lots';
import { useDirectLabelPrint, type DirectPrintResult } from './direct-print';
import './uniform.css';

const t = messages.popDirectLotLabel;

type DirectOrder = ListOrder | 'location';

type ScanFilter =
  { kind: 'location'; locationId: number; label: string } | { kind: 'batch'; batchNo: string };

const orderText = messages.popUniform.order;

const defaultOrderOf = (state: LabelState): DirectOrder =>
  state === 'UNPRINTED' ? 'oldest' : 'newest';

const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

interface ResultView {
  tone: PuToastTone;
  text: string;
}

const toResultView = (results: readonly DirectPrintResult[], isReprint: boolean): ResultView => {
  const count = (outcome: DirectPrintResult['outcome']) =>
    results.filter((each) => each.outcome === outcome).length;
  const printed = count('printed');
  const failed = count('printFailed');
  const notSent = count('notSent');
  const issueFailed = results.filter((each) => each.outcome === 'issueFailed');

  if (count('issueForbidden') > 0) return { tone: 'bad', text: t.result.forbidden };

  const tail = [
    issueFailed.length > 0
      ? t.result.issueFailed(issueFailed.length, issueFailed[0]?.message ?? '')
      : '',
    notSent > 0 ? t.result.notSent(notSent) : '',
  ].join('');

  if (failed > 0) {
    return { tone: 'warn', text: t.result.partial(results.length, printed, failed) + tail };
  }

  if (printed === 0) return { tone: 'bad', text: tail.trim() };

  return {
    tone: tail === '' ? 'ok' : 'warn',
    text: (isReprint ? t.result.reprinted : t.result.printed(printed)) + tail,
  };
};

export const PopDirectLotLabelScreen = () => {
  const { client } = useApiClient();
  const { workerNo, plantId = null, warehouseId: terminalWarehouseId = null } = usePopIdentity();
  const printing = useDirectLabelPrint(workerNo);

  const [tab, setTab] = useState<LabelState>('UNPRINTED');
  const [order, setOrder] = useState<DirectOrder>('location');
  const [chosenWarehouseId, setChosenWarehouseId] = useState<number | null>(null);
  const [scanFilter, setScanFilter] = useState<ScanFilter | null>(null);
  const [query, setQuery] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [isReasonOpen, setReasonOpen] = useState(false);
  const [scannedLot, setScannedLot] = useState<FoundLot | null>(null);

  const warehouses = useWarehouses();
  const isWarehouseTerminal = terminalWarehouseId !== null;
  const warehouseId = terminalWarehouseId ?? chosenWarehouseId;
  const plantWarehouses = useMemo(
    () => (warehouses.data ?? []).filter((each) => each.plantId === plantId),
    [warehouses.data, plantId],
  );
  const filter = useMemo(
    (): DirectLotFilter => ({
      warehouseId,
      locationId: scanFilter?.kind === 'location' ? scanFilter.locationId : null,
      batchNo: scanFilter?.kind === 'batch' ? scanFilter.batchNo : null,
    }),
    [warehouseId, scanFilter],
  );

  const unprinted = useDirectRegistrationLots(plantId, 'UNPRINTED', filter);
  const printed = useDirectRegistrationLots(tab === 'PRINTED' ? plantId : null, 'PRINTED', filter);
  const current = tab === 'UNPRINTED' ? unprinted : printed;

  const printers = usePrinters();
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [pickedPrinter, setPickedPrinter] = useState<string | null>(null);
  const [rememberedPrinter] = useState(storedPrinterName);
  const headPrinter = choosePrinter(
    printers.data ?? [],
    pickedPrinter,
    isPrinterSelectable ? rememberedPrinter : null,
  ).printer;

  const unprintedCount = unprinted.data?.unprintedCount ?? null;
  const isPrintedTab = tab === 'PRINTED';

  const all = useMemo(() => {
    const items = current.data?.items ?? [];
    return scannedLot === null ||
      scannedLot.state !== tab ||
      items.some((lot) => lot.lotId === scannedLot.lot.lotId)
      ? items
      : [scannedLot.lot, ...items];
  }, [current.data, scannedLot, tab]);
  const ordered = useMemo(
    () =>
      order === 'location'
        ? [...all].sort(byLocation)
        : sortByTime(all, order, (lot) =>
            isPrintedTab ? (lot.labelIssue?.lastIssuedAt ?? lot.postedAt) : lot.postedAt,
          ),
    [all, order, isPrintedTab],
  );
  const rows = useMemo(
    () => ordered.filter((lot) => matchesDirectLot(lot, query)),
    [ordered, query],
  );
  const lotById = useMemo(() => new Map(all.map((lot) => [lot.lotId, lot] as const)), [all]);
  const chosen = all.filter((lot) => selected.has(lot.lotId));
  const chosenNeedingReason = chosen.filter(needsReissueReason);
  const asksReason = chosenNeedingReason.length > 0;
  const reasons = useReissueReasons(asksReason);
  const isBusy = printing.isRunning;
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const allOn = rows.length > 0 && rows.every((lot) => selected.has(lot.lotId));

  const [revealId, setRevealId] = useState<number | null>(null);

  const chooseTab = (next: LabelState): void => {
    setTab(next);
    setOrder((previous) => (previous === 'location' ? previous : defaultOrderOf(next)));
    setSelected(new Set());
    setScanError(null);
    setQuery('');
  };

  const toggle = (lotId: number): void => {
    setSelected((previous) => {
      if (isPrintedTab) return previous.has(lotId) ? new Set() : new Set([lotId]);

      const next = new Set(previous);

      if (next.has(lotId)) next.delete(lotId);
      else next.add(lotId);

      return next;
    });
  };

  const selectAll = (on: boolean): void => {
    setSelected(on ? new Set(rows.map((lot) => lot.lotId)) : new Set());
  };

  const submitScan = async (value: string): Promise<void> => {
    const code = value.trim();

    if (code === '' || plantId === null) return;

    const inView = all.find((lot) => lot.lotNo === code);
    const applyScanFilter = (next: ScanFilter): void => {
      setScanFilter(next);
      setScannedLot(null);
      setSelected(new Set());
      setQuery('');
      setScanError(null);
    };

    if (inView !== undefined) {
      setSelected((previous) =>
        isPrintedTab ? new Set([inView.lotId]) : new Set([...previous, inView.lotId]),
      );
      setQuery('');
      setScanError(null);
      setRevealId(inView.lotId);
      return;
    }

    let found;
    let location;
    let isBatch = false;

    try {
      [found, location] = await Promise.all([
        findDirectLot(client, plantId, code),
        findLocation(client, code, warehouseId),
      ]);
      if (found === null && location === null) {
        isBatch = await hasBatch(client, plantId, code, warehouseId);
      }
    } catch {
      setQuery('');
      setScanError(t.search.lookupFailed);
      return;
    }

    if (found === null && location !== null) {
      applyScanFilter({ kind: 'location', ...location });
      return;
    }

    if (found === null && isBatch) {
      applyScanFilter({ kind: 'batch', batchNo: code });
      return;
    }

    if (found === null) {
      setQuery('');
      setScanError(t.search.notDirect);
      return;
    }

    setScanFilter(null);

    setTab(found.state);
    setScannedLot(found);
    setOrder((previous) => (previous === 'location' ? previous : defaultOrderOf(found.state)));
    setSelected(new Set([found.lot.lotId]));
    setScanError(null);
    setQuery(found.lot.lotNo);
  };

  const startPrint = async (reasonCode: string | null): Promise<void> => {
    const results = await printing.run(chosen, {
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
      reissueReasonCode: reasonCode,
    });

    setSelected(new Set());
    const view = toResultView(results, isPrintedTab);

    puToast(view.text, view.tone);
  };

  const actionBar = (
    <PuActionBar
      label={t.bar.label}
      lead={
        <span className="pu-lead">
          {printing.progress !== null
            ? t.bar.running(printing.progress.done + 1, printing.progress.total)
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
      <PuButton
        variant="primary"
        icon="print"
        disabled={!canPrint}
        onClick={() => {
          if (asksReason) setReasonOpen(true);
          else void startPrint(null);
        }}
      >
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
        <PrinterChip
          printers={printers.data}
          selected={headPrinter}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={isBusy}
          onRetry={() => {
            void printers.refetch();
          }}
          onSelect={(name) => {
            setPickedPrinter(name);
            rememberPrinterName(name);
          }}
        />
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
                    setChosenWarehouseId(value === null || value === '' ? null : Number(value));
                    setScanFilter(null);
                    setSelected(new Set());
                  }}
                />
              </div>
            )}
            <div className="pdl-scan">
              <PuScanField
                bare
                label={t.search.label}
                value={query}
                disabled={isBusy}
                error={scanError}
                manual={{ search: true }}
                onChange={(value) => {
                  setQuery(value);
                  setScanError(null);
                }}
                onSubmit={(value) => {
                  void submitScan(value);
                }}
              >
                {scanFilter === null ? null : (
                  <PuNote
                    action={
                      <PuButton
                        size="sm"
                        onClick={() => {
                          setScanFilter(null);
                          setSelected(new Set());
                        }}
                      >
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
                          setQuery('');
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
                  onChange={setOrder}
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
            {isPrintedTab && printed.data?.truncated === true ? (
              <PuNote>{t.search.recentOnly(PRINTED_RECENT)}</PuNote>
            ) : null}
            {list}
          </PuSection>
        </PuStack>
      </PuScreen>

      {isReasonOpen ? (
        <ReasonDialog
          reasons={reasons}
          count={chosen.length}
          needCount={isPrintedTab ? null : chosenNeedingReason.length}
          isReprint={isPrintedTab}
          onCancel={() => {
            setReasonOpen(false);
          }}
          onConfirm={(code) => {
            setReasonOpen(false);
            void startPrint(code);
          }}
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
          const place = placeViewOf(lot);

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
                {place === null ? '–' : <PuPlaceName name={place.name} code={place.code} />}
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

const ReasonDialog = ({
  reasons,
  count,
  needCount,
  isReprint,
  onCancel,
  onConfirm,
}: {
  reasons: ReturnType<typeof useReissueReasons>;
  count: number;
  needCount: number | null;
  isReprint: boolean;
  onCancel: () => void;
  onConfirm: (code: string) => void;
}) => {
  const [code, setCode] = useState<string | null>(null);

  return (
    <PuDialog
      title={t.reasons.title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{messages.popUniform.dialog.cancel}</PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={code === null}
            onClick={() => {
              if (code !== null) onConfirm(code);
            }}
          >
            {isReprint ? t.bar.reprint : t.reasons.confirm(count)}
          </PuButton>
        </>
      }
    >
      <div className="pdl-reasons">
        <ReasonPicker
          reasons={reasons.data ?? []}
          isLoading={reasons.isPending}
          isError={reasons.isError}
          selected={code}
          isLocked={false}
          onSelect={setCode}
          label={t.reasons.label}
          hint={
            code === null ? (
              <PuChip tone="bad">
                {needCount === null ? t.reasons.need : t.reasons.needFailed(needCount)}
              </PuChip>
            ) : undefined
          }
        />
      </div>
    </PuDialog>
  );
};
