import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { formatBaseQty } from '../../patterns/package-qty';
import { PopTopPrinter } from '../../patterns/pop-top-status';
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
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelPrinterChip } from '../pop-material-lot-label/label-printer';
import { nextBundleSeq, type BundleGroup, type GoodsIssueBundle } from './bundles';
import {
  DemandWorkOrderRows,
  LabelStatus,
  LotNoText,
  ReasonDialog,
  demandLinesOf,
  destinationOf,
  shortAt,
} from './label-parts';
import { BundleLabelSheet } from './label-sheets';
import { PRINTED_PERIODS } from './split-lots';
import { useBundleLabels } from './use-bundle-labels';

const t = messages.goodsIssueQr;
const b = t.bundle;

type Step = 'reason' | 'preview' | null;

export const BundleLabels = ({ kindSwitch }: { kindSwitch: (isLocked: boolean) => ReactNode }) => {
  const bundles = useBundleLabels();
  const {
    workerNo,
    plantId,
    isBusy,
    tab,
    isPrintedTab,
    chooseTab,
    period,
    order,
    query,
    current,
    rows,
    groups,
    selected,
    chosen,
    setPicked,
    isAllOn,
    canPrint,
    reasonCount,
    reasons,
    printedNote,
    elsewhere,
  } = bundles;
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [step, setStep] = useState<Step>(null);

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
      revealKey={bundles.revealKey}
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
        elsewhere === null
          ? t.empty.searchNone
          : isPrintedTab
            ? b.searchInUnprinted(elsewhere.goodsIssueNo)
            : b.searchInPrinted(elsewhere.goodsIssueNo)
      }
    >
      {elsewhere === null ? null : (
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
      <PopTopPrinter>
        <LabelPrinterChip printer={bundles.printer} isLocked={isBusy} />
      </PopTopPrinter>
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
                error={bundles.scanError}
                manual={{ search: true }}
                onChange={bundles.changeQuery}
                onSubmit={bundles.submitScan}
              >
                {query.trim() === '' ? null : (
                  <PuNote
                    action={
                      <PuButton size="sm" onClick={bundles.clearQuery}>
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
                onChange={bundles.changePeriod}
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
                        <PuCount>{bundles.unprintedCount ?? '?'}</PuCount>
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
                  onChange={bundles.changeOrder}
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
                  onClick={bundles.clearPicked}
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
            {bundles.progress === null ? null : (
              <PuNote live>
                {t.bar.running(bundles.progress.done + 1, bundles.progress.total)}
              </PuNote>
            )}
            {current.data?.truncated === true ? (
              <PuNote tone="warn">{t.cutOff(current.data.items.length)}</PuNote>
            ) : null}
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
            setStep(null);
            void bundles.startPrint(reasonCode);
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
          <BundleLabelSheet bundle={bundle} />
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
