import { messages } from '@omf-mes/i18n';
import { useMemo, useState, type ReactNode } from 'react';

import { useLabelPaper } from '../../patterns/label/label-paper';
import { layoutBundleSheet } from '../../patterns/label/bundle-sheet';
import { SheetPreview } from '../../patterns/label/sheet-preview';
import { formatBaseQty } from '../../patterns/package-qty';
import { usePopIdentity } from '../../patterns/pop-identity';
import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import {
  PuActionBar,
  PuButton,
  PuCount,
  PuDialog,
  PuEmpty,
  PuHelpButton,
  PuItemName,
  PuNote,
  PuPickTile,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuStack,
  puToast,
} from '../../patterns/pop-uniform';
import { useReissueReasons } from '../pop-material-lot-label/queries';
import { useBundleLabelPrint } from './bundle-print';
import {
  compareBundles,
  groupBundles,
  isExactBundleCode,
  matchesBundle,
  needsBundleReason,
  nextBundleSeq,
  toBundleFields,
  useGoodsIssueBundles,
  type BundleGroup,
  type GoodsIssueBundle,
} from './bundles';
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
import { PRINTED_PERIODS, type LabelState, type PrintedPeriod } from './split-lots';

const t = messages.goodsIssueQr;
const b = t.bundle;

type Order = 'newest' | 'oldest';

type Step = 'reason' | 'preview' | null;

export const BundleLabels = ({ kindSwitch }: { kindSwitch: (isLocked: boolean) => ReactNode }) => {
  const { workerNo, plantId = null } = usePopIdentity();
  const printing = useBundleLabelPrint(workerNo);
  const isBusy = printing.isRunning;

  const [tab, setTab] = useState<LabelState>('UNPRINTED');
  const [period, setPeriod] = useState<PrintedPeriod>('week');
  const [order, setOrder] = useState<Order>('newest');
  const [query, setQuery] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [step, setStep] = useState<Step>(null);
  const [printedNote, setPrintedNote] = useState<string | null>(null);
  const [revealKey, setRevealKey] = useState<string | null>(null);

  const isPrintedTab = tab === 'PRINTED';
  const unprinted = useGoodsIssueBundles(plantId, 'UNPRINTED', period);
  const printed = useGoodsIssueBundles(
    isPrintedTab || query.trim() !== '' ? plantId : null,
    'PRINTED',
    period,
  );
  const current = isPrintedTab ? printed : unprinted;
  const other = isPrintedTab ? unprinted : printed;

  const { headPrinter, isPrinterSelectable, printerChip } = useLabelPrinter(isBusy);

  const sorted = useMemo(
    () =>
      [...(current.data?.items ?? [])].sort((left, right) =>
        order === 'oldest'
          ? compareBundles(left, right)
          : right.issuedAt.localeCompare(left.issuedAt) || compareBundles(left, right),
      ),
    [current.data, order],
  );
  const rows = useMemo(
    () => sorted.filter((bundle) => matchesBundle(bundle, query)),
    [sorted, query],
  );
  const groups = useMemo(() => groupBundles(rows), [rows]);
  const chosen = sorted.filter((bundle) => selected.has(bundle.labelLineId)).sort(compareBundles);
  const reasonCount = chosen.filter(needsBundleReason).length;
  const reasons = useReissueReasons(reasonCount > 0);
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const isAllOn = rows.length > 0 && rows.every((bundle) => selected.has(bundle.labelLineId));
  const elsewhere =
    query.trim() === ''
      ? undefined
      : other.data?.items.find((bundle) => matchesBundle(bundle, query));

  const chooseTab = (next: LabelState, keepQuery = false): void => {
    setTab(next);
    setOrder('newest');
    setPrintedNote(null);
    setSelected(new Set());
    setReasonCode(null);
    setScanError(null);
    if (!keepQuery) setQuery('');
  };

  const setPicked = (bundles: readonly GoodsIssueBundle[], on: boolean): void => {
    setSelected((previous) => {
      const next = new Set(previous);

      for (const { labelLineId } of bundles) {
        if (on) next.add(labelLineId);
        else next.delete(labelLineId);
      }

      return next;
    });
  };

  const submitScan = (value: string): void => {
    const code = value.trim();
    const exact = sorted.filter((bundle) => isExactBundleCode(bundle, code));

    if (exact.length === 1 && exact[0] !== undefined) {
      setPicked(exact, true);
      setQuery('');
      setRevealKey(String(exact[0].goodsIssueId));
      return;
    }

    const isNowhere =
      other.data !== undefined &&
      ![...sorted, ...other.data.items].some((bundle) => matchesBundle(bundle, code));

    if (isNowhere) {
      setQuery('');
      setScanError(b.notFound(code));
    }
  };

  const startPrint = async (): Promise<void> => {
    setStep(null);
    const results = await printing.run(chosen, {
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
      reissueReasonCode: reasonCode,
    });

    setSelected(new Set());
    setReasonCode(null);
    const view = toResultView(results, isPrintedTab ? t.result.reprinted : b.printed);

    if (view.tone === 'ok' && !isPrintedTab) setPrintedNote(view.text);
    else {
      setPrintedNote(null);
      puToast(view.text, view.tone);
    }
  };

  const actionBar = (
    <PuActionBar
      label={t.bar.label}
      lead={
        <span className="pu-lead">
          {chosen[0] === undefined
            ? isPrintedTab
              ? b.awaitingReprint
              : b.awaiting
            : t.bar.picked(
                chosen[0].item.itemName,
                new Set(chosen.map((bundle) => bundle.item.itemId)).size - 1,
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
          setStep(reasonCount > 0 ? 'reason' : 'preview');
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
    <PuEmpty icon="bad" title={b.loadFailedTitle} hint={t.empty.loadFailedBody}>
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
      label={b.list}
      unit={b.unit}
      revealKey={revealKey}
    >
      <div className="giq-groups" role="group" aria-label={b.list}>
        {groups.map((group) => (
          <BundleGroupCard
            key={group.goodsIssueId}
            group={group}
            selected={selected}
            isLocked={isBusy}
            onPick={setPicked}
          />
        ))}
      </div>
    </PuScrollList>
  ) : query.trim() !== '' ? (
    <PuEmpty
      icon="search"
      title={b.searchTitle(isPrintedTab ? t.tabs.printed : t.tabs.unprinted)}
      hint={
        elsewhere === undefined
          ? t.empty.searchNone
          : isPrintedTab
            ? b.searchInUnprinted(elsewhere.goodsIssueNo)
            : b.searchInPrinted(elsewhere.goodsIssueNo)
      }
    >
      {elsewhere === undefined ? null : (
        <PuButton
          onClick={() => {
            chooseTab(isPrintedTab ? 'UNPRINTED' : 'PRINTED', true);
          }}
        >
          {isPrintedTab ? t.empty.showInUnprinted : t.empty.showInPrinted}
        </PuButton>
      )}
    </PuEmpty>
  ) : isPrintedTab ? (
    <PuEmpty icon="print" title={b.printedEmpty(t.periods[period])} hint={t.empty.printedBody} />
  ) : (
    <PuEmpty icon="box" title={b.unprintedEmpty} hint={b.unprintedEmptyHint} />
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
                label={b.search}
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
                options={[
                  {
                    value: 'UNPRINTED',
                    disabled: isBusy,
                    label: (
                      <>
                        {t.tabs.unprinted}
                        <PuCount>{unprinted.data?.unprintedCount ?? '?'}</PuCount>
                      </>
                    ),
                  },
                  { value: 'PRINTED', disabled: isBusy, label: t.tabs.printed },
                ]}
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
                  onChange={setOrder}
                />
                <PuHelpButton title={b.helpTitle}>
                  <div className="giq-help">
                    <p>{b.helpIntro}</p>
                    <ul>
                      {b.helpItems.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </PuHelpButton>
                {isPrintedTab ? null : (
                  <PuButton
                    size="sm"
                    disabled={rows.length === 0 || isAllOn || isBusy}
                    onClick={() => {
                      setPicked(rows, true);
                    }}
                  >
                    {t.bar.selectAll(rows.length)}
                  </PuButton>
                )}
                <PuButton
                  size="sm"
                  disabled={chosen.length === 0 || isBusy}
                  onClick={() => {
                    setSelected(new Set());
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

      {step === 'reason' ? (
        <ReasonDialog
          reasons={reasons}
          need={isPrintedTab ? t.reasons.need : b.needFailed(reasonCount)}
          confirmLabel={
            isPrintedTab ? t.bar.reprint(chosen.length) : t.reasons.confirm(chosen.length)
          }
          onCancel={() => {
            setStep(null);
          }}
          onConfirm={(code) => {
            setReasonCode(code);
            setStep('preview');
          }}
        />
      ) : null}
      {step === 'preview' ? (
        <BundlePreviewDialog
          bundles={chosen}
          isReprint={isPrintedTab}
          onCancel={() => {
            setStep(null);
          }}
          onPrint={() => {
            void startPrint();
          }}
        />
      ) : null}
    </main>
  );
};

const BundleGroupCard = ({
  group,
  selected,
  isLocked,
  onPick,
}: {
  group: BundleGroup;
  selected: ReadonlySet<number>;
  isLocked: boolean;
  onPick: (bundles: readonly GoodsIssueBundle[], on: boolean) => void;
}) => {
  const [first] = group.bundles;
  const isOn = group.bundles.every((bundle) => selected.has(bundle.labelLineId));

  if (first === undefined) return null;

  const destination = destinationOf(first.destination);
  const lineCodes = demandLinesOf(group.bundles.map((bundle) => bundle.demandWorkOrders));

  return (
    <section
      className="giq-group"
      data-scroll-row={String(group.goodsIssueId)}
      aria-label={b.issue(first.goodsIssueNo)}
    >
      <header className="giq-bundle-head">
        <b>{b.issue(first.goodsIssueNo)}</b>
        <span>{b.issuedAt(shortAt(first.issuedAt))}</span>
        {destination === '' && lineCodes === '' ? null : (
          <span className="giq-origin-line">
            {destination === '' ? null : <span>{b.destination(destination)}</span>}
            {lineCodes === '' ? null : <span>{t.group.productionLine(lineCodes)}</span>}
          </span>
        )}
        <PuButton
          size="sm"
          disabled={isLocked}
          aria-label={t.group.toggleOf(first.goodsIssueNo, isOn, group.bundles.length)}
          onClick={() => {
            onPick(group.bundles, !isOn);
          }}
        >
          {isOn ? t.bar.clearSelection : t.group.selectAll(group.bundles.length)}
        </PuButton>
      </header>
      <div className="giq-bundles">
        {group.bundles.map((bundle) => {
          const isPicked = selected.has(bundle.labelLineId);

          return (
            <PuPickTile
              key={bundle.labelLineId}
              checked={isPicked}
              label={b.choose(bundle.goodsIssueNo, bundle.item.itemCode, bundle.uomCode)}
              disabled={isLocked}
              className="giq-tile giq-bundle"
              onToggle={() => {
                onPick([bundle], !isPicked);
              }}
            >
              <PuItemName code={bundle.item.itemCode} name={bundle.item.itemName} />
              <span className="giq-bundle-total">
                <span className="giq-qty">{formatBaseQty(bundle.qty, bundle.uomCode)}</span>
                <span>{b.lotCount(bundle.lots.length)}</span>
              </span>
              <LabelStatus issue={bundle.labelIssue} />
            </PuPickTile>
          );
        })}
      </div>
    </section>
  );
};

const BundlePreviewDialog = ({
  bundles,
  isReprint,
  onCancel,
  onPrint,
}: {
  bundles: readonly GoodsIssueBundle[];
  isReprint: boolean;
  onCancel: () => void;
  onPrint: () => void;
}) => {
  const [index, setIndex] = useState(0);
  const paper = useLabelPaper(terminalPrinterName());
  const bundle = bundles[Math.min(index, bundles.length - 1)];

  if (bundle === undefined) return null;

  const issueSeq = nextBundleSeq(bundle);
  const destination = destinationOf(bundle.destination);

  return (
    <PuDialog
      title={isReprint ? t.preview.reprintTitle : t.preview.title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{t.preview.close}</PuButton>
          <PuButton variant="primary" icon="print" onClick={onPrint}>
            {isReprint ? t.preview.reprint(bundles.length) : t.preview.print(bundles.length)}
          </PuButton>
        </>
      }
    >
      <div className="giq-preview">
        <figure className="giq-label">
          <b>{b.kind}</b>
          <SheetPreview
            sheet={layoutBundleSheet(toBundleFields(bundle, issueSeq), paper ?? undefined)}
            label={`${bundle.goodsIssueNo} ${bundle.item.itemCode}`}
            className="giq-label-svg giq-bundle-svg"
          />
          {bundle.labelIssue === null ? null : (
            <span className="giq-label-reissue">{t.preview.reissue(issueSeq)}</span>
          )}
        </figure>
        <dl className="giq-meta">
          <dt>{b.attachTo}</dt>
          <dd>{b.attachValue(bundle.goodsIssueNo, destination)}</dd>
          <dt>{b.lots}</dt>
          <dd>
            <ul className="giq-bundle-lots" aria-label={b.lots}>
              {bundle.lots.map((lot) => (
                <li key={lot.lotId}>
                  <LotNoText lotNo={lot.lotNo} className="pu-mono" />
                  <span>{formatBaseQty(lot.qty, bundle.uomCode)}</span>
                </li>
              ))}
            </ul>
          </dd>
          <DemandWorkOrderRows workOrders={bundle.demandWorkOrders} />
        </dl>
        {bundles.length > 1 ? (
          <nav className="giq-preview-pager" aria-label={t.preview.page(index + 1, bundles.length)}>
            <PuButton
              disabled={index <= 0}
              onClick={() => {
                setIndex(index - 1);
              }}
            >
              {t.preview.prev}
            </PuButton>
            <span>{t.preview.page(index + 1, bundles.length)}</span>
            <PuButton
              disabled={index >= bundles.length - 1}
              onClick={() => {
                setIndex(index + 1);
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
