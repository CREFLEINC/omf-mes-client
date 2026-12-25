import { messages } from '@omf-mes/i18n';
import { useMemo, useState, type ReactNode } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCount,
  PuDialog,
  PuEmpty,
  PuHelpButton,
  PuNote,
  PuItemName,
  PuPickTile,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuStack,
  puToast,
} from '../../patterns/pop-uniform';
import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import { useLabelPaper } from '../../patterns/label/label-paper';
import { layoutIssueSheet, layoutRemainingSheet } from '../../patterns/label/split-sheet';
import { SheetPreview } from '../../patterns/label/sheet-preview';
import { materialLotLabelFieldsOf } from '../../patterns/material-lot-label-print';
import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { LabelPreview } from '../pop-material-lot-label/label-preview';
import { useReissueReasons } from '../pop-material-lot-label/queries';
import { BundleLabels } from './bundle-labels';
import { useGoodsIssueBundles } from './bundles';
import {
  DemandWorkOrderRows,
  LabelStatus,
  LotNoText,
  ReasonDialog,
  demandLinesOf,
  destinationOf,
  shortAt,
  toResultView,
  useLabelPrinter,
} from './label-parts';
import {
  PRINTED_PERIODS,
  comparePrintOrder,
  familyKey,
  groupSplitLots,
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
  type SplitLotGroup,
  type SplitMaterialLot,
} from './split-lots';
import { useSplitLabelPrint } from './split-print';
import './uniform.css';

const t = messages.goodsIssueQr;

type Order = 'newest' | 'oldest';

const DEFAULT_ORDER: Record<LabelState, Order> = { UNPRINTED: 'newest', PRINTED: 'newest' };

const sourceText = (lot: SplitMaterialLot): string => {
  const source = sourceOf(lot);
  if (source === null) return '';
  return source.kind === 'issue'
    ? t.preview.source.issue(source.no, source.lineNo)
    : t.preview.source.picking(source.no, source.lineNo);
};

const groupSourceText = (lot: SplitMaterialLot): string => {
  const source = sourceOf(lot);
  if (source === null) return '';
  return source.kind === 'issue'
    ? t.group.issue(source.no, String(source.lineNo))
    : t.group.picking(source.no, String(source.lineNo));
};

const SplitLotLabels = ({ kindSwitch }: { kindSwitch: (isLocked: boolean) => ReactNode }) => {
  const { workerNo, plantId = null } = usePopIdentity();
  const printing = useSplitLabelPrint(workerNo);
  const isBusy = printing.isRunning;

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

  const { headPrinter, isPrinterSelectable, printerChip } = useLabelPrinter(isBusy);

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
  const groups = useMemo(() => groupSplitLots(rows), [rows]);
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
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const allOn = rows.length > 0 && rows.every((lot) => selected.has(lot.lotId));

  const [revealKey, setRevealKey] = useState<string | null>(null);

  const chooseTab = (next: LabelState, keepQuery = false): void => {
    setTab(next);
    setOrder(DEFAULT_ORDER[next]);
    setOrderPicked(false);
    setPrintedNote(null);
    setSelected(new Set());
    setReasonCode(null);
    setScanError(null);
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

  const setGroupPicked = (group: SplitLotGroup, on: boolean): void => {
    setSelected((previous) => {
      const next = new Set(previous);

      for (const { lotId } of group.lots) {
        if (on) next.add(lotId);
        else next.delete(lotId);
      }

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
      setRevealKey(familyKey(lot));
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
    const result = toResultView(results, isReprint ? t.result.reprinted : t.result.printed);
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
    <PuActionBar
      label={t.bar.label}
      lead={
        <span className="pu-lead">
          {chosen[0] === undefined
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
    <PuScrollList
      key={`${tab}|${period}|${order}|${query}`}
      label={t.table.label}
      unit={t.group.unit}
      revealKey={revealKey}
    >
      <div className="giq-groups" role="group" aria-label={t.table.label}>
        {groups.map((group) => (
          <SplitGroupCard
            key={group.key}
            group={group}
            packageNote={packageNotes.get(group.key)}
            selected={selected}
            isLocked={isBusy}
            onToggle={toggle}
            onToggleAll={setGroupPicked}
          />
        ))}
      </div>
    </PuScrollList>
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
    <main className="pop-ui pu-wh giq-screen" aria-label={t.title}>
      <h1 className="giq-title">{t.title}</h1>
      {printerChip}

      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="giq-body" actionBar={actionBar}>
        <PuStack fill>
          <div className="giq-top">
            {kindSwitch(isBusy)}
            <div className="giq-scan">
              <PuScanField
                bare
                label={t.search.label}
                value={query}
                disabled={isBusy}
                error={scanError}
                manual={{ search: true }}
                onChange={(value) => {
                  setQuery(value);
                  setSelected(new Set());
                  setScanError(null);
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
              <PuSeg
                label={t.periods.label}
                value={period}
                options={PRINTED_PERIODS.map((each) => ({
                  value: each,
                  label: t.periods[each],
                  disabled: isBusy,
                }))}
                onChange={(next) => {
                  setPeriod(next);
                  setSelected(new Set());
                }}
              />
            ) : null}
          </div>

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
                  }}
                />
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
          </PuSection>
        </PuStack>
      </PuScreen>

      {isReasonOpen ? (
        <ReasonDialog
          reasons={reasons}
          need={isPrintedTab ? t.reasons.need : t.reasons.needFailed(chosenNeedingReason.length)}
          confirmLabel={
            isPrintedTab ? t.bar.reprint(chosen.length) : t.reasons.confirm(chosen.length)
          }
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

const SplitGroupCard = ({
  group,
  packageNote,
  selected,
  isLocked,
  onToggle,
  onToggleAll,
}: {
  group: SplitLotGroup;
  packageNote: string | undefined;
  selected: ReadonlySet<number>;
  isLocked: boolean;
  onToggle: (lotId: number) => void;
  onToggleAll: (group: SplitLotGroup, on: boolean) => void;
}) => {
  const [first] = group.lots;
  const isOn = group.lots.every((lot) => selected.has(lot.lotId));

  if (first === undefined) return null;

  const lineCodes = demandLinesOf(group.lots.map((lot) => lot.demandWorkOrders));

  return (
    <section
      className="giq-group"
      data-scroll-row={group.key}
      aria-label={`${first.item.itemName} ${sourceOf(first)?.no ?? ''}`.trim()}
    >
      <header>
        <PuItemName code={first.item.itemCode} name={first.item.itemName} />
        <div className="giq-origin">
          <span>
            {t.group.parentLot} <span title={group.parentLotNo}>{group.parentLotNo}</span>
          </span>
          <span className="giq-origin-line">
            <span>{groupSourceText(first)}</span>
            <span>{t.group.splitAt(shortAt(first.splitAt))}</span>
            {lineCodes === '' ? null : <span>{t.group.productionLine(lineCodes)}</span>}
            {packageNote === undefined ? null : <span title={packageNote}>{packageNote}</span>}
          </span>
        </div>
        <PuButton
          size="sm"
          disabled={isLocked}
          aria-label={t.group.toggleOf(first.item.itemName, isOn, group.lots.length)}
          onClick={() => {
            onToggleAll(group, !isOn);
          }}
        >
          {isOn ? t.bar.clearSelection : t.group.selectAll(group.lots.length)}
        </PuButton>
      </header>
      <div className="giq-tiles">
        {group.lots.map((lot, index) => (
          <PuPickTile
            key={lot.lotId}
            checked={selected.has(lot.lotId)}
            label={t.table.choose(lot.lotNo)}
            disabled={isLocked}
            className="giq-tile"
            onToggle={() => {
              onToggle(lot.lotId);
            }}
          >
            <span className="giq-kind">
              <b>{isRemainingParent(lot) ? t.table.kindRemaining : t.group.split(index + 1)}</b>
              {lot.labelQtyChanged ? <PuChip tone="warn">{t.table.qtyChanged}</PuChip> : null}
            </span>
            {isRemainingParent(lot) || lot.lotNo.startsWith(group.parentLotNo) ? null : (
              <span className="giq-sub">{lot.lotNo}</span>
            )}
            {isServerReasoned(lot) ? null : <LabelStatus issue={lot.labelIssue} />}
            <span className="giq-qty">{formatBaseQty(lot.qty, lot.uomCode)}</span>
          </PuPickTile>
        ))}
      </div>
    </section>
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
                  destinationOf(lot.destination),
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
          <DemandWorkOrderRows workOrders={lot.demandWorkOrders} />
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

type LabelKind = 'split' | 'bundle';

const LabelKindSwitch = ({
  kind,
  isLocked,
  onChange,
}: {
  kind: LabelKind;
  isLocked: boolean;
  onChange: (kind: LabelKind) => void;
}) => {
  const { plantId = null } = usePopIdentity();
  const split = useSplitMaterialLots(plantId, 'UNPRINTED', 'week');
  const bundle = useGoodsIssueBundles(plantId, 'UNPRINTED', 'week');
  const counts = { split: split.data?.unprintedCount, bundle: bundle.data?.unprintedCount };

  return (
    <PuSeg
      label={t.kinds.label}
      value={kind}
      options={(['split', 'bundle'] as const).map((each) => ({
        value: each,
        disabled: isLocked,
        label: (
          <>
            {t.kinds[each]}
            <PuCount>{counts[each] ?? '?'}</PuCount>
          </>
        ),
      }))}
      onChange={onChange}
    />
  );
};

export const GoodsIssueQrScreen = () => {
  const [kind, setKind] = useState<LabelKind>('split');
  const kindSwitch = (isLocked: boolean) => (
    <LabelKindSwitch kind={kind} isLocked={isLocked} onChange={setKind} />
  );

  return kind === 'split' ? (
    <SplitLotLabels kindSwitch={kindSwitch} />
  ) : (
    <BundleLabels kindSwitch={kindSwitch} />
  );
};
