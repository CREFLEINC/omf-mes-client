import { messages } from '@omf-mes/i18n';
import { useMemo, useRef, useState, type RefObject } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { usePopIdentity } from '../../patterns/pop-identity';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCount,
  PuDialog,
  PuEmpty,
  PuHelpButton,
  PuIcon,
  PuNote,
  PuPager,
  PuScanField,
  PuScreen,
  PuSection,
  PuSeg,
  PuStack,
  PuTiles,
  puToast,
  useClientPage,
  useFitTableRows,
  type PuToastTone,
} from '../../patterns/pop-uniform';
import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import { useLabelPaper } from '../../patterns/label/label-paper';
import { layoutIssueSheet, layoutRemainingSheet } from '../../patterns/label/split-sheet';
import { SheetPreview } from '../../patterns/label/sheet-preview';
import { materialLotLabelFieldsOf } from '../../patterns/material-lot-label-print';
import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { LabelPreview } from '../pop-material-lot-label/label-preview';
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
import {
  PRINTED_PERIODS,
  PRINT_FAILED,
  comparePrintOrder,
  familyKey,
  isRemainingParent,
  packageGroupNotes,
  isServerReasoned,
  matchesSplitLot,
  needsReissueReason,
  nextIssueSeq,
  siblingIds,
  sortForPrint,
  sourceOf,
  toIssueFields,
  toLabelLot,
  toRemainingFields,
  usesIssueSheet,
  usesRemainingSheet,
  useSplitMaterialLots,
  type LabelState,
  type PrintedPeriod,
  type SplitMaterialLot,
} from './split-lots';
import { useSplitLabelPrint, type SplitPrintResult } from './split-print';
import './uniform.css';

const t = messages.goodsIssueQr;

type Order = 'newest' | 'oldest';

const DEFAULT_ORDER: Record<LabelState, Order> = { UNPRINTED: 'newest', PRINTED: 'newest' };

const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

const SYSTEM_ROLE_NAMES = messages.warehouseLocation.values.systemRoles;

const sourceLineText = (lot: SplitMaterialLot): string => {
  const source = sourceOf(lot);
  if (source === null) return '—';
  return source.kind === 'issue'
    ? t.table.issueLine(source.no, source.lineNo)
    : t.table.pickingLine(source.no, source.lineNo);
};

const sourceText = (lot: SplitMaterialLot): string => {
  const source = sourceOf(lot);
  if (source === null) return '';
  return source.kind === 'issue'
    ? t.preview.source.issue(source.no, source.lineNo)
    : t.preview.source.picking(source.no, source.lineNo);
};

/* 서버가 만든 자리(창고 전체·적치 대기)는 위치 코드 대신 이름을 보인다(omf-all-around#485). */
const destinationOf = (lot: SplitMaterialLot): string => {
  if (lot.destination === null) return '';
  const { warehouseCode, locationCode, systemRoleCode } = lot.destination;
  return `${warehouseCode} / ${systemRoleCode === null ? locationCode : SYSTEM_ROLE_NAMES[systemRoleCode]}`;
};

interface ResultView {
  tone: PuToastTone;
  text: string;
}

const toResultView = (results: readonly SplitPrintResult[], isReprint: boolean): ResultView => {
  const count = (outcome: SplitPrintResult['outcome']) =>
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
    text: (isReprint ? t.result.reprinted(printed) : t.result.printed(printed)) + tail,
  };
};

export const GoodsIssueQrScreen = () => {
  const { workerNo, plantId = null } = usePopIdentity();
  const printing = useSplitLabelPrint(workerNo);

  const [tab, setTab] = useState<LabelState>('UNPRINTED');
  const [period, setPeriod] = useState<PrintedPeriod>('week');
  const [order, setOrder] = useState<Order>(DEFAULT_ORDER.UNPRINTED);
  const [isOrderPicked, setOrderPicked] = useState(false);
  const [printedNote, setPrintedNote] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ index: number } | null>(null);
  const [isReasonOpen, setReasonOpen] = useState(false);

  const unprinted = useSplitMaterialLots(plantId, 'UNPRINTED', period);
  const printed = useSplitMaterialLots(
    tab === 'PRINTED' || query.trim() !== '' ? plantId : null,
    'PRINTED',
    period,
  );
  const current = tab === 'UNPRINTED' ? unprinted : printed;
  const other = tab === 'UNPRINTED' ? printed : unprinted;

  const printers = usePrinters();
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [pickedPrinter, setPickedPrinter] = useState<string | null>(null);
  const [rememberedPrinter] = useState(storedPrinterName);
  const printerChoice = choosePrinter(
    printers.data ?? [],
    pickedPrinter,
    isPrinterSelectable ? rememberedPrinter : null,
  );
  const headPrinter = printerChoice.printer;

  const unprintedCount = unprinted.data?.unprintedCount ?? null;

  const keepsServerOrder = tab === 'PRINTED' && !isOrderPicked;
  const sorted = useMemo(
    () =>
      keepsServerOrder
        ? (current.data?.items ?? [])
        : [...(current.data?.items ?? [])].sort((left, right) =>
            order === 'oldest'
              ? comparePrintOrder(left, right)
              : right.splitAt.localeCompare(left.splitAt) || comparePrintOrder(left, right),
          ),
    [current.data, order, keepsServerOrder],
  );
  const rows = useMemo(() => sorted.filter((lot) => matchesSplitLot(lot, query)), [sorted, query]);
  const packageNotes = useMemo(() => packageGroupNotes(sorted, formatQty), [sorted]);
  const lotById = useMemo(
    () => new Map((current.data?.items ?? []).map((lot) => [lot.lotId, lot] as const)),
    [current.data],
  );
  const chosen = [...selected].flatMap((lotId) => {
    const lot = lotById.get(lotId);

    return lot === undefined ? [] : [lot];
  });
  const chosenNeedingReason = chosen.filter(needsReissueReason);
  const needsReason = chosenNeedingReason.length > 0;
  const asksReason = needsReason || (tab === 'PRINTED' && chosen.length > 0);
  const reasons = useReissueReasons(asksReason);
  const reasonName =
    reasonCode === null
      ? null
      : (reasons.data?.find((reason) => reason.code === reasonCode)?.name ?? reasonCode);
  const isBusy = printing.isRunning;
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const allOn = rows.length > 0 && rows.every((lot) => selected.has(lot.lotId));

  const tableFitRef = useRef<HTMLDivElement>(null);
  const pageSize = useFitTableRows(tableFitRef, { fallback: 5 });
  const page = useClientPage(rows, pageSize);

  const chooseTab = (next: LabelState, keepQuery = false): void => {
    setTab(next);
    setOrder(DEFAULT_ORDER[next]);
    setOrderPicked(false);
    setPrintedNote(null);
    setSelected(new Set());
    setReasonCode(null);
    setScanError(null);
    page.setPage(1);
    if (!keepQuery) setQuery('');
  };

  const toggle = (lotId: number): void => {
    const lot = lotById.get(lotId);
    const pair =
      tab === 'UNPRINTED' && lot !== undefined
        ? siblingIds(current.data?.items ?? [], lot)
        : [lotId];

    setSelected((previous) => {
      const next = new Set(previous);

      if (next.has(lotId)) next.delete(lotId);
      else for (const id of pair) next.add(id);

      return next;
    });
  };

  const selectAll = (on: boolean): void => {
    setSelected(on ? new Set(rows.map((lot) => lot.lotId)) : new Set());
    if (!on) setReasonCode(null);
  };

  const submitScan = (value: string): void => {
    const code = value.trim();
    const matching = sorted.filter((lot) => matchesSplitLot(lot, code));
    const exact = matching.filter((lot) => lot.lotNo === code);

    if (exact.length === 1 && exact[0] !== undefined) {
      const lot = exact[0];

      toggle(lot.lotId);
      setQuery('');
      page.showIndex(sorted.indexOf(lot));
      return;
    }

    const isNowhere =
      matching.length === 0 &&
      other.data !== undefined &&
      !other.data.items.some((lot) => matchesSplitLot(lot, code));

    if (isNowhere) {
      setQuery('');
      setScanError(t.search.notFound(code));
    }
  };

  const printList = sortForPrint(chosen);

  const startPrint = async (): Promise<void> => {
    const lots = printList;
    const isReprint = tab === 'PRINTED';

    setPreview(null);
    const results = await printing.run(lots, {
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
      reissueReasonCode: reasonCode,
    });

    setSelected(new Set());
    setReasonCode(null);
    const remainingPrinted = results.filter(
      (each) =>
        each.outcome === 'printed' &&
        lots.some((lot) => lot.lotId === each.lotId && isRemainingParent(lot)),
    );
    const besideCount = remainingPrinted.filter((each) => each.isRemainingSheet === true).length;
    const replaceCount = remainingPrinted.length - besideCount;
    const result = toResultView(results, isReprint);
    const view = isReprint
      ? result
      : {
          ...result,
          text:
            result.text +
            (replaceCount > 0 ? t.result.remainingHint(replaceCount) : '') +
            (besideCount > 0 ? t.result.remainingBesideHint(besideCount) : ''),
        };

    if (view.tone === 'ok' && !isReprint) setPrintedNote(view.text);
    else {
      setPrintedNote(null);
      puToast(view.text, view.tone);
    }
  };

  const isPrintedTab = tab === 'PRINTED';
  const searchElsewhere =
    query.trim() === ''
      ? undefined
      : (other.data?.items ?? []).find((lot) => matchesSplitLot(lot, query));

  const actionBar = (
    <PuActionBar label={t.bar.label}>
      <PuButton
        variant="primary"
        icon="print"
        disabled={!canPrint}
        onClick={() => {
          setReasonCode(null);
          if (asksReason) setReasonOpen(true);
          else setPreview({ index: 0 });
        }}
      >
        {isPrintedTab
          ? chosen.length === 0
            ? t.bar.reprintNone
            : t.bar.reprint(chosen.length)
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
    <SplitTable
      lots={page.items}
      packageNotes={packageNotes}
      selected={selected}
      isLocked={isBusy}
      onToggle={toggle}
      fitRef={tableFitRef}
    />
  ) : (
    <EmptyList
      tab={tab}
      period={period}
      query={query}
      elsewhere={searchElsewhere ?? null}
      onShowElsewhere={() => {
        chooseTab(isPrintedTab ? 'UNPRINTED' : 'PRINTED', true);
      }}
    />
  );

  return (
    <main className="pop-ui giq-screen" aria-label={t.title}>
      <h1 className="giq-title">{t.title}</h1>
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

      <PuScreen className="giq-body" actionBar={actionBar}>
        <PuStack fill>
          <PuSection className="giq-top" grow={false}>
            <div className="giq-scan">
              <PuScanField
                label={t.search.label}
                value={query}
                disabled={isBusy}
                error={scanError}
                manual={{ search: true }}
                onChange={(value) => {
                  setQuery(value);
                  setSelected(new Set());
                  setScanError(null);
                  page.setPage(1);
                }}
                onSubmit={submitScan}
              >
                {query.trim() === '' ? null : (
                  <PuNote
                    action={
                      <PuButton
                        size="sm"
                        onClick={() => {
                          setQuery('');
                          page.setPage(1);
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
            {isPrintedTab ? (
              <div className="pu-field giq-period">
                <span className="pu-label">{t.periods.label}</span>
                <PuTiles
                  label={t.periods.label}
                  cols={3}
                  value={period}
                  disabled={isBusy}
                  options={PRINTED_PERIODS.map((each) => ({
                    value: each,
                    label: t.periods[each],
                  }))}
                  onChange={(next) => {
                    setPeriod(next);
                    setSelected(new Set());
                    page.setPage(1);
                  }}
                />
              </div>
            ) : null}
          </PuSection>

          <PuSection
            className="giq-list"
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
                <PuHelpButton title={t.help.title}>
                  <div className="giq-help">
                    <p>{t.help.intro}</p>
                    <ul>
                      {t.help.items.map((item) => (
                        <li key={item.term}>
                          <b>{item.term}</b> {item.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                </PuHelpButton>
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
            {printedNote === null ? null : (
              <PuNote
                tone="ok"
                live
                action={
                  <PuButton
                    size="sm"
                    onClick={() => {
                      chooseTab('PRINTED');
                    }}
                  >
                    {t.result.showPrinted}
                  </PuButton>
                }
              >
                {printedNote}
              </PuNote>
            )}
            {printing.progress === null ? null : (
              <PuNote live>
                {t.bar.running(printing.progress.done + 1, printing.progress.total)}
              </PuNote>
            )}
            {list}
            <div className="giq-foot">
              <PuSeg
                label={t.order.label}
                value={order}
                options={(['newest', 'oldest'] as const).map((each) => ({
                  value: each,
                  label: t.order[each],
                }))}
                onChange={(next) => {
                  setOrder(next);
                  setOrderPicked(true);
                  page.setPage(1);
                }}
              />
              <PuPager
                label={t.table.label}
                total={page.total}
                page={page.page}
                pages={page.pages}
                onPage={page.setPage}
              />
            </div>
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
            setReasonCode(code);
            setReasonOpen(false);
            setPreview({ index: 0 });
          }}
        />
      ) : null}
      {preview === null ? null : (
        <PreviewDialog
          lots={printList}
          index={preview.index}
          isReprint={isPrintedTab}
          onMove={(index) => {
            setPreview({ index });
          }}
          onCancel={() => {
            setPreview(null);
          }}
          onPrint={() => {
            void startPrint();
          }}
        />
      )}
    </main>
  );
};

const LotNoText = ({ lotNo, className }: { lotNo: string; className?: string }) => {
  const parts = lotNo.split('|');

  return (
    <span className={className} title={lotNo}>
      {parts.map((part, index) => (
        <span key={`${String(index)}-${part}`}>
          <span className="giq-seg">{index < parts.length - 1 ? `${part}|` : part}</span>
          {index < parts.length - 1 ? <wbr /> : null}
        </span>
      ))}
    </span>
  );
};

const LabelStatus = ({ lot }: { lot: SplitMaterialLot }) => {
  const issue = lot.labelIssue;

  if (issue === null) return <PuChip>{t.status.unissued}</PuChip>;

  if (issue.lastPrintOutcomeCode === PRINT_FAILED) {
    return <PuChip tone="bad">{t.status.failed(issue.issueCount)}</PuChip>;
  }

  return (
    <>
      <PuChip tone={issue.lastPrintOutcomeCode === 'PENDING' ? 'info' : 'ok'}>
        {issue.lastPrintOutcomeCode === 'PENDING'
          ? t.status.pending(issue.lastIssueSeq)
          : t.status.printed(issue.lastIssueSeq)}
      </PuChip>
      <span className="giq-sub">{shortAt(issue.lastIssuedAt)}</span>
    </>
  );
};

const SplitTable = ({
  lots,
  selected,
  isLocked,
  onToggle,
  fitRef,
  packageNotes,
}: {
  lots: readonly SplitMaterialLot[];
  selected: ReadonlySet<number>;
  isLocked: boolean;
  onToggle: (lotId: number) => void;
  fitRef: RefObject<HTMLDivElement | null>;
  packageNotes: ReadonlyMap<string, string>;
}) => {
  const noted = new Set<string>();

  return (
    <div ref={fitRef} className="giq-table" role="group" aria-label={t.table.label}>
      <div className="pu-table-wrap">
        <table className="pu-table">
          <thead>
            <tr>
              <th className="fit mid">{t.table.select}</th>
              <th className="fit">{t.table.lotNo}</th>
              <th className="fit">{t.table.parentLot}</th>
              <th className="giq-itemcol">{t.table.item}</th>
              <th className="num fit">{t.table.qty}</th>
              <th className="fit">{t.table.issue}</th>
              <th className="giq-destcol">{t.table.destination}</th>
              <th className="fit giq-splitcol">{t.table.splitAt}</th>
              <th className="fit mid">{t.table.labelColumn}</th>
            </tr>
          </thead>
          <tbody>
            {lots.map((lot) => {
              const isChecked = selected.has(lot.lotId);
              const family = familyKey(lot);
              const packageNote =
                isRemainingParent(lot) || noted.has(family) ? undefined : packageNotes.get(family);
              if (packageNote !== undefined) noted.add(family);

              return (
                <tr
                  key={lot.lotId}
                  className={isChecked ? 'is-on' : undefined}
                  onClick={
                    isLocked
                      ? undefined
                      : () => {
                          onToggle(lot.lotId);
                        }
                  }
                >
                  <td className="fit mid">
                    <button
                      type="button"
                      role="checkbox"
                      className="giq-box"
                      aria-checked={isChecked}
                      aria-label={t.table.choose(lot.lotNo)}
                      disabled={isLocked}
                      onClick={(event) => {
                        event.stopPropagation();
                        onToggle(lot.lotId);
                      }}
                    >
                      {isChecked ? <PuIcon name="check" /> : null}
                    </button>
                  </td>
                  <td className="fit giq-lotcol">
                    <span className="giq-kind">
                      <span className="giq-chips">
                        <PuChip tone={isRemainingParent(lot) ? 'warn' : 'info'}>
                          {isRemainingParent(lot) ? t.table.kindRemaining : t.table.kindSplit}
                        </PuChip>
                        {lot.labelQtyChanged ? (
                          <PuChip tone="warn">{t.table.qtyChanged}</PuChip>
                        ) : null}
                      </span>
                      <LotNoText className="pu-mono giq-lotno" lotNo={lot.lotNo} />
                      {packageNote === undefined ? null : (
                        <span className="giq-pack" title={packageNote}>
                          {packageNote}
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="fit giq-lotcol">
                    {lot.parentLot === null ? (
                      '—'
                    ) : (
                      <LotNoText className="pu-mono giq-one" lotNo={lot.parentLot.lotNo} />
                    )}
                  </td>
                  <td className="giq-itemcol" title={`${lot.item.itemCode} ${lot.item.itemName}`}>
                    <span className="giq-one">
                      <b>{lot.item.itemCode}</b> {lot.item.itemName}
                    </span>
                  </td>
                  <td className="num fit">{formatBaseQty(lot.qty, lot.uomCode)}</td>
                  <td className="fit giq-issuecol">{sourceLineText(lot)}</td>
                  <td className="giq-destcol" title={destinationOf(lot)}>
                    <span className="giq-one">
                      {destinationOf(lot) === '' ? '—' : destinationOf(lot)}
                    </span>
                  </td>
                  <td className="fit giq-splitcol">{shortAt(lot.splitAt)}</td>
                  <td className="fit mid">
                    <LabelStatus lot={lot} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const EmptyList = ({
  tab,
  period,
  query,
  elsewhere,
  onShowElsewhere,
}: {
  tab: LabelState;
  period: PrintedPeriod;
  query: string;
  elsewhere: SplitMaterialLot | null;
  onShowElsewhere: () => void;
}) => {
  if (query.trim() !== '') {
    return (
      <PuEmpty
        icon="search"
        title={t.empty.searchTitle(tab === 'UNPRINTED' ? t.tabs.unprinted : t.tabs.printed)}
        hint={
          elsewhere === null
            ? t.empty.searchNone
            : tab === 'UNPRINTED'
              ? t.empty.searchInPrinted(elsewhere.lotNo)
              : t.empty.searchInUnprinted(elsewhere.lotNo)
        }
      >
        {elsewhere === null ? null : (
          <PuButton onClick={onShowElsewhere}>
            {tab === 'UNPRINTED' ? t.empty.showInPrinted : t.empty.showInUnprinted}
          </PuButton>
        )}
      </PuEmpty>
    );
  }

  return tab === 'UNPRINTED' ? (
    <PuEmpty icon="box" title={t.empty.unprintedTitle} hint={t.empty.unprintedBody} />
  ) : (
    <PuEmpty
      icon="print"
      title={t.empty.printedTitle(t.periods[period])}
      hint={t.empty.printedBody}
    />
  );
};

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
            {isReprint ? t.bar.reprint(count) : t.reasons.confirm(count)}
          </PuButton>
        </>
      }
    >
      <div className="giq-reasons">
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

const PreviewDialog = ({
  lots,
  index,
  isReprint,
  onMove,
  onCancel,
  onPrint,
}: {
  lots: readonly SplitMaterialLot[];
  index: number;
  isReprint: boolean;
  onMove: (index: number) => void;
  onCancel: () => void;
  onPrint: () => void;
}) => {
  const lot = lots[Math.min(index, lots.length - 1)];
  const paper = useLabelPaper(terminalPrinterName());

  if (lot === undefined) return null;

  const label = toLabelLot(lot);

  return (
    <PuDialog
      title={isReprint ? t.preview.reprintTitle : t.preview.title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{t.preview.close}</PuButton>
          <PuButton variant="primary" icon="print" onClick={onPrint}>
            {isReprint ? t.preview.reprint(lots.length) : t.preview.print(lots.length)}
          </PuButton>
        </>
      }
    >
      <div className="giq-preview">
        <figure className="giq-label">
          <b>{isRemainingParent(lot) ? t.preview.kindRemaining : t.preview.kind}</b>
          {usesRemainingSheet(lot, paper) ? (
            <SheetPreview
              sheet={layoutRemainingSheet(toRemainingFields(lot, nextIssueSeq(lot)), paper)}
              label={lot.lotNo}
              className="giq-label-svg"
            />
          ) : usesIssueSheet(lot, paper) ? (
            <SheetPreview
              sheet={layoutIssueSheet(toIssueFields(lot, nextIssueSeq(lot)), paper)}
              label={lot.lotNo}
              className="giq-label-svg"
            />
          ) : (
            <LabelPreview
              fields={materialLotLabelFieldsOf(label, nextIssueSeq(lot))}
              paper={paper}
              className="giq-label-svg"
            />
          )}
          {isReprint || isServerReasoned(lot) ? (
            <span className="giq-label-reissue">
              {isServerReasoned(lot)
                ? `${t.preview.reissue(nextIssueSeq(lot))} (${t.preview.lotSplitReason})`
                : t.preview.reissue(nextIssueSeq(lot))}
            </span>
          ) : null}
        </figure>
        <dl className="giq-meta">
          {isRemainingParent(lot) ? (
            <>
              <dt>{t.preview.remainBag}</dt>
              <dd>
                {t.preview.remainValue(
                  formatBaseQty(lot.qty, lot.uomCode),
                  sourceText(lot),
                  lot.location?.locationCode ?? '',
                )}
              </dd>
            </>
          ) : (
            <>
              <dt>{t.preview.bag}</dt>
              <dd>
                {t.preview.bagValue(
                  formatBaseQty(lot.qty, lot.uomCode),
                  sourceText(lot),
                  destinationOf(lot),
                )}
              </dd>
            </>
          )}
          {lot.parentLot === null ? null : (
            <>
              <dt>{t.preview.parent}</dt>
              <dd className="pu-mono">
                <LotNoText lotNo={lot.parentLot.lotNo} />
              </dd>
            </>
          )}
        </dl>
        {lots.length > 1 ? (
          <nav className="giq-preview-pager" aria-label={t.preview.page(index + 1, lots.length)}>
            <PuButton
              disabled={index <= 0}
              onClick={() => {
                onMove(index - 1);
              }}
            >
              {t.preview.prev}
            </PuButton>
            <span>{t.preview.page(index + 1, lots.length)}</span>
            <PuButton
              disabled={index >= lots.length - 1}
              onClick={() => {
                onMove(index + 1);
              }}
            >
              {t.preview.next}
            </PuButton>
          </nav>
        ) : null}
      </div>
    </PuDialog>
  );
};
