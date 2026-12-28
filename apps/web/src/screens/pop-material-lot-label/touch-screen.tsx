import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { TAB_ORDER, isMissingRoute } from '../../patterns/material-lot-precreate';
import { formatQty } from '../../patterns/package-qty';
import { PopSelect } from '../../patterns/pop-select';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuButton,
  PuCount,
  PuEmpty,
  PuHelpButton,
  PuItemName,
  PuNote,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { ApiRequestError } from '../../patterns/request';
import { IssueBar, IssueStatusNote } from './issue-bar';
import { ISSUE_UNITS, type IssueUnit } from './issue-unit';
import { LabelDialogs } from './label-dialogs';
import { LabelTable } from './label-table';
import { PoLineTable, PoList } from './po-tables';
import { PrinterChip } from './printer-chip';
import { ReasonPicker } from './reason-picker';
import { ItemTable, SupplierList } from './supplier-list';
import { isWaiting } from './types';
import { pairRefOf, useMaterialLotLabel } from './use-material-lot-label';
import './uniform.css';

const t = messages.popMaterialLotLabel;
const tp = t.precreate;
const tc = tp.threeCols;
const tpo = tp.po;

const unitValue = (unit: IssueUnit): string => (unit === null ? 'all' : String(unit));

export const TouchMaterialLotLabel = () => {
  const createNoteId = useId();
  const work = useMaterialLotLabel();
  const {
    batch,
    isPoFlow,
    scanInputRef,
    suppliers,
    supplierRows,
    supplierTotal,
    purchaseOrders,
    poRows,
    poTotal,
    poLines,
    lineRows,
    checkableLines,
    checkedLineRows,
    checkedLineTotal,
    openedLine,
    scopedLine,
    issueByLine,
    pairs,
    pairRows,
    pairTotal,
    lots,
    generation,
    reasons,
    printers,
    printerChoice,
    headPrinter,
    pickedKey,
    pickedRow,
    tableLots,
    selected,
    selectedUnprinted,
    isLocked,
    isShowingResults,
    isFrozen,
    clearSelection,
    chooseSupplier,
    chooseLeftView,
    changeScan,
    choosePo,
    toggleLine,
    selectAllLines,
    openLine,
    choosePair,
    chooseTab,
    toggle,
    chooseUnit,
    refreshLots,
    submitScan,
    isLooking,
    summary,
    confirmResults,
    barState,
    bulkMax,
    printedPicked,
    unprintedCount,
    remaining,
    lotTotal,
    tableShown,
    pageSelectable,
    selectPageLots,
    isLoadingLots,
    requestIssue,
    requestVoid,
    retryPrint,
    clearLines,
    choosePrinterName,
    scanText,
    findQ,
    pickedSupplier,
    picked,
    tab,
    scanned,
    scanError,
    scanFound,
    checked,
    reasonCode,
    unit,
    snapshot,
    pickedPo,
    checkedLines,
    collecting,
    collectError,
    poRouteMissing,
    openedLineId,
    leftView,
    workerNo,
    plantId,
    openBatch,
    openBulk,
    openRevise,
    setReasonCode,
  } = work;

  const isReprintTab = tab === 'PRINTED' || tab === 'RECEIVED';
  const statusNote = <IssueStatusNote state={barState} />;
  const hasStatusNote =
    barState.kind === 'running' || barState.kind === 'paused' || barState.kind === 'done';
  const listProblem = (query: { isError: boolean; refetch: () => unknown }) =>
    query.isError ? (
      <PuNote
        tone="bad"
        action={
          <PuButton
            size="sm"
            onClick={() => {
              void query.refetch();
            }}
          >
            {t.work.retry}
          </PuButton>
        }
      >
        {t.work.loadFailed}
      </PuNote>
    ) : null;

  const findSummary =
    findQ !== '' && scanError === null && scanFound === null
      ? isPoFlow
        ? tpo.findResult(findQ, poTotal)
        : tp.findResult(findQ, supplierTotal)
      : null;
  const leftViewTabs = poRouteMissing ? undefined : (
    <PuSeg
      label={tpo.viewLabel}
      value={leftView}
      options={[
        { value: 'PO', label: tpo.title, disabled: isFrozen || collecting },
        { value: 'SUPPLIER', label: tc.suppliers, disabled: isFrozen || collecting },
      ]}
      onChange={chooseLeftView}
    />
  );

  const findBar = (
    <div className="mll-findbar">
      {leftViewTabs}
      <PuScanField
        bare
        className="mll-find-field"
        label={tp.scanLabel}
        value={scanText}
        inputRef={scanInputRef}
        pendingText={isLooking ? messages.popUniform.scan.checking : undefined}
        disabled={isFrozen || plantId === null}
        error={scanError}
        manual={{ label: tp.scanManual, search: true }}
        onChange={changeScan}
        onSubmit={(value) => {
          void submitScan(value);
        }}
      >
        {scanFound !== null ? (
          <PuNote tone="ok" live>
            {tp.lookup.found(tp.tabs[scanFound])}
            {isReprintTab ? ` ${tp.lookup.foundReprint}` : null}
          </PuNote>
        ) : findSummary !== null ? (
          <PuNote live>{findSummary}</PuNote>
        ) : null}
      </PuScanField>
    </div>
  );

  const emptyMid = <div className="mll-waiting" aria-busy="true" />;

  const supplierSection = (
    <PuSection className="mll-left" title={tc.suppliers} meta={<span>{tpo.sortHint}</span>}>
      {plantId === null ? (
        <PuEmpty icon="info" title={t.work.noPlant} />
      ) : suppliers.isError ? (
        listProblem(suppliers)
      ) : suppliers.isPending ? (
        emptyMid
      ) : supplierRows.length === 0 ? (
        <PuEmpty icon="search" title={findQ === '' ? tc.emptySuppliers : tc.noMatchSuppliers} />
      ) : (
        <PuScrollList
          key={`supplier|${findQ}`}
          label={tc.suppliers}
          revealKey={pickedSupplier?.supplierId ?? null}
          total={supplierTotal}
          onNearEnd={() => {
            if (suppliers.hasNextPage && !suppliers.isFetching) void suppliers.fetchNextPage();
          }}
        >
          <SupplierList
            suppliers={supplierRows}
            selectedId={pickedSupplier?.supplierId ?? null}
            isLocked={isFrozen}
            onSelect={chooseSupplier}
          />
        </PuScrollList>
      )}
    </PuSection>
  );

  const itemSection = (
    <PuSection
      className="mll-mid"
      title={pickedSupplier === null ? tc.items : tc.itemsOf(pickedSupplier.name)}
    >
      {pickedSupplier === null ? (
        <PuEmpty icon="box" title={tc.pickSupplier} />
      ) : pairs.isError ? (
        listProblem(pairs)
      ) : pairs.isPending ? (
        emptyMid
      ) : pairRows.length === 0 ? (
        <PuEmpty icon="search" title={tc.emptyItems} />
      ) : (
        <PuScrollList
          className="table"
          key={`${String(pickedSupplier.supplierId)}|${findQ}`}
          label={tc.items}
          revealKey={picked?.ref.itemId ?? null}
          total={pairTotal}
          onNearEnd={() => {
            if (pairs.hasNextPage && !pairs.isFetching) void pairs.fetchNextPage();
          }}
        >
          <ItemTable
            pairs={pairRows}
            selectedKey={pickedKey}
            isLocked={isFrozen}
            onSelect={(row) => {
              choosePair({ ref: pairRefOf(row), row });
            }}
          />
        </PuScrollList>
      )}
    </PuSection>
  );

  const poSection = (
    <PuSection className="mll-left" title={tpo.listTitle} meta={<span>{tpo.sortHint}</span>}>
      {plantId === null ? (
        <PuEmpty icon="info" title={t.work.noPlant} />
      ) : purchaseOrders.isError ? (
        isMissingRoute(purchaseOrders.error) ? null : (
          listProblem(purchaseOrders)
        )
      ) : purchaseOrders.isPending ? (
        emptyMid
      ) : poRows.length === 0 ? (
        <PuEmpty icon="search" title={findQ === '' ? tpo.empty : tpo.noMatch} hint={tpo.noPoHint}>
          <PuButton
            size="sm"
            disabled={isFrozen}
            onClick={() => {
              chooseLeftView('SUPPLIER');
            }}
          >
            {tpo.toSuppliers}
          </PuButton>
        </PuEmpty>
      ) : (
        <PuScrollList
          key={`po|${findQ}`}
          label={tpo.title}
          revealKey={pickedPo?.purchaseOrderId ?? null}
          total={poTotal}
          onNearEnd={() => {
            if (purchaseOrders.hasNextPage && !purchaseOrders.isFetching)
              void purchaseOrders.fetchNextPage();
          }}
        >
          <PoList
            orders={poRows}
            selectedId={pickedPo?.purchaseOrderId ?? null}
            isLocked={isFrozen || collecting}
            onSelect={choosePo}
          />
        </PuScrollList>
      )}
    </PuSection>
  );

  const unitPicker = (
    <>
      <span className="pu-label" id={`${createNoteId}-unit`}>
        {t.bar.unit.label}
      </span>
      <PopSelect
        className="mll-unit-select"
        aria-labelledby={`${createNoteId}-unit`}
        value={unitValue(unit)}
        disabled={isFrozen}
        options={ISSUE_UNITS.map((each) => ({
          value: unitValue(each),
          label: each === null ? t.bar.unit.all : t.bar.unit.each(each),
        }))}
        onChange={(value) => {
          chooseUnit(value === 'all' ? null : Number(value));
        }}
      />
    </>
  );

  const lineSection = (
    <PuSection
      className="mll-mid mll-lines"
      labelId={`${createNoteId}-po`}
      title={pickedPo === null ? tpo.lines : tpo.linesTitle(pickedPo.purchaseOrderNo)}
      meta={
        pickedPo === null ? undefined : (
          <PuButton
            size="sm"
            disabled={isFrozen || collecting || checkableLines.length === 0}
            onClick={() => {
              if (checkedLineRows.length > 0) clearLines();
              else selectAllLines();
            }}
          >
            {checkedLineRows.length > 0 ? t.bar.clear : tpo.selectAll}
          </PuButton>
        )
      }
    >
      {pickedPo === null ? (
        <PuEmpty icon="box" title={tpo.pickPo} />
      ) : (
        <>
          {collectError === null ? null : <PuNote tone="bad">{collectError}</PuNote>}
          {hasStatusNote || unit === null || checkedLineTotal <= unit ? null : (
            <PuNote>{t.bar.unitNote(unit)}</PuNote>
          )}
          {poLines.isError ? (
            listProblem(poLines)
          ) : poLines.isPending ? (
            emptyMid
          ) : lineRows.length === 0 ? (
            <PuEmpty icon="box" title={tpo.emptyLines} />
          ) : (
            <PuScrollList
              className="table"
              key={pickedPo.purchaseOrderId}
              label={tpo.linesTitle(pickedPo.purchaseOrderNo)}
              revealKey={picked === null ? null : openedLineId}
            >
              <PoLineTable
                lines={lineRows}
                checked={checkedLines}
                openedId={picked === null ? null : openedLineId}
                isLocked={isFrozen || collecting}
                onToggle={toggleLine}
                onOpen={openLine}
                label={tpo.linesTitle(pickedPo.purchaseOrderNo)}
              />
            </PuScrollList>
          )}
          {collecting ? (
            <div className="mll-loading" role="status">
              <b>{tpo.collecting}</b>
              <span>{tp.loadingHint}</span>
            </div>
          ) : null}
        </>
      )}
    </PuSection>
  );

  const tabs = (
    <div className="mll-tabs">
      <PuSeg
        label={tp.tabsLabel}
        value={tab}
        options={TAB_ORDER.map((each) => ({
          value: each,
          disabled: isFrozen,
          label:
            each === 'UNPRINTED' && unprintedCount !== null ? (
              <>
                {tp.tabs[each]}
                <PuCount>{unprintedCount}</PuCount>
              </>
            ) : (
              tp.tabs[each]
            ),
        }))}
        onChange={chooseTab}
      />
    </div>
  );

  const lotsConflict = lots.error instanceof ApiRequestError && lots.error.httpStatus === 409;

  const renderGenerationNotice = () => {
    if (tab !== 'UNPRINTED' || generation === null) return null;

    if (
      (generation.status === 'NO_DEFAULT' || generation.status === 'NO_CONVERSION') &&
      tableLots.length > 0 &&
      (scopedLine === null || tableLots.length === 1)
    ) {
      return (
        <PuNote tone="warn">
          <b>{tp.notes.wholeLot[generation.status]}</b> {tp.notes.divideHint}
        </PuNote>
      );
    }

    return null;
  };

  const renderEmpty = () => {
    if (tab === 'UNPRINTED' && generation !== null && scopedLine === null) {
      if (generation.status === 'NO_OPEN_PO') {
        return (
          <PuEmpty icon="info" title={tp.notes.NO_OPEN_PO} hint={tp.notes.noOpenPoHint}>
            <span className="mll-dim">{tp.notes.manualHint}</span>
          </PuEmpty>
        );
      }
      if (generation.status === 'NO_CONVERSION') {
        return (
          <PuEmpty icon="info" title={tp.notes.NO_CONVERSION} hint={tp.notes.noConversionHint}>
            <span className="mll-dim">{tp.notes.manualHint}</span>
          </PuEmpty>
        );
      }
      if (generation.status === 'NO_DEFAULT') return null;
    }

    return <PuEmpty icon="box" title={tp.empty[tab]} />;
  };

  const fact = (label: string, value: string) => (
    <span className="mll-fact">
      <small>{label}</small>
      <b>{value}</b>
    </span>
  );

  const inspectionText = (isRequired: boolean): string =>
    isRequired ? tc.iqcRequired : tc.iqcNone;

  const facts =
    openedLine !== null ? (
      <>
        {fact(tpo.lineColumns.ordered, `${formatQty(openedLine.orderedQty)} ${openedLine.uomCode}`)}
        {fact(
          tpo.lineColumns.remaining,
          `${formatQty(openedLine.remainingQty)} ${openedLine.uomCode}`,
        )}
        {fact(tpo.lineColumns.iqc, inspectionText(openedLine.inspectionRequired))}
      </>
    ) : (
      <>
        {picked === null || !isPoFlow
          ? null
          : fact(t.work.fields.supplier, picked.ref.supplierName)}
        {pickedRow === null
          ? null
          : fact(tpo.lineColumns.iqc, inspectionText(pickedRow.inspectionRequired))}
      </>
    );

  const lotActions =
    tab !== 'UNPRINTED' ? null : (
      <span className="mll-lot-actions">
        {scopedLine === null ? (
          <PuButton
            size="sm"
            icon="plus"
            disabled={isLocked || isShowingResults || workerNo === null}
            aria-describedby={workerNo === null ? createNoteId : undefined}
            onClick={() => {
              openBatch();
            }}
          >
            {t.work.create}
          </PuButton>
        ) : null}
        <PuButton
          size="sm"
          disabled={isFrozen || (checked.size === 0 && pageSelectable.length === 0)}
          onClick={() => {
            if (checked.size > 0) clearSelection();
            else selectPageLots();
          }}
        >
          {checked.size > 0
            ? t.bar.clear
            : lots.hasNextPage
              ? t.bar.selectLoaded(pageSelectable.length)
              : t.bar.selectAll}
        </PuButton>
      </span>
    );

  const lead = ((): string | undefined => {
    if (workerNo === null) return t.bar.lead.worker;
    if (issueByLine)
      return checkedLineRows.length === 0
        ? t.bar.lead.pickLine
        : t.bar.lead.lines(checkedLineRows.length, checkedLineTotal);
    if (picked === null) return isPoFlow ? t.bar.lead.pickPo : t.bar.lead.pickSupplier;
    if (tab === 'VOIDED') return undefined;
    if (selected.length === 0) return isReprintTab ? t.bar.lead.pickReprint : t.bar.lead.pickLot;
    if (isReprintTab && reasonCode === null) return t.bar.lead.reason;

    return t.bar.lead.lots(picked.ref.itemName, selected.length);
  })();

  const lineResultSection =
    snapshot?.fromLines === true ? (
      <PuSection
        className="mll-right"
        labelId={`${createNoteId}-result`}
        title={pickedPo === null ? tpo.lines : tpo.resultTitle(pickedPo.purchaseOrderNo)}
        meta={<b>{t.work.resultSummary(summary.printed, summary.unfinished.length)}</b>}
      >
        {hasStatusNote ? statusNote : null}
        <PuScrollList className="table" label={t.table.columns.result}>
          <LabelTable
            tab="UNPRINTED"
            lots={snapshot.lots}
            checked={checked}
            onToggle={toggle}
            isLocked={isLocked}
            showResults
            batch={batch}
            label={pickedPo === null ? tpo.lines : tpo.resultTitle(pickedPo.purchaseOrderNo)}
          />
        </PuScrollList>
      </PuSection>
    ) : null;

  const pairSection =
    lineResultSection ??
    (picked === null ? (
      <PuSection className="mll-right" label={tc.items}>
        <PuEmpty icon="list" title={tc.pickItem} />
      </PuSection>
    ) : (
      <PuSection
        className="mll-right"
        labelId={`${createNoteId}-pair`}
        title={<PuItemName code={picked.ref.itemCode} name={picked.ref.itemName} />}
        meta={
          isShowingResults ? (
            <b>{t.work.resultSummary(summary.printed, summary.unfinished.length)}</b>
          ) : (
            <>
              <PuHelpButton title={t.work.help}>
                <div className="mll-help">
                  <p>{t.work.helpIntro}</p>
                  <ul>
                    {t.work.helpItems.map((item) => (
                      <li key={item.term}>
                        <b>{item.term}</b> {item.text}
                      </li>
                    ))}
                  </ul>
                </div>
              </PuHelpButton>
              {workerNo === null ? (
                <span id={createNoteId} hidden>
                  {messages.popChrome.workerMissing}
                </span>
              ) : null}
              <PuButton
                size="sm"
                icon="print"
                disabled={isLocked || workerNo === null || plantId === null || bulkMax === 0}
                aria-describedby={workerNo === null ? createNoteId : undefined}
                onClick={() => {
                  openBulk();
                }}
              >
                {tp.bulk.action}
              </PuButton>
            </>
          )
        }
      >
        <div className="mll-facts">
          {facts}
          {lotActions}
        </div>
        {tabs}
        {hasStatusNote ? statusNote : null}
        {(isReprintTab && selected.length === 0) || tab === 'VOIDED' ? (
          <div className="mll-tab-note">
            <PuNote>{tp.tabNotes[tab]}</PuNote>
          </div>
        ) : null}
        {lotsConflict ? (
          <PuNote
            tone="bad"
            action={
              <PuButton size="sm" onClick={refreshLots}>
                {t.work.retry}
              </PuButton>
            }
          >
            {tp.notes.conflict}
          </PuNote>
        ) : lots.isError ? (
          <PuNote
            tone="bad"
            action={
              <PuButton size="sm" onClick={refreshLots}>
                {t.work.retry}
              </PuButton>
            }
          >
            {t.work.loadFailed}
          </PuNote>
        ) : null}
        {renderGenerationNotice()}
        {hasStatusNote ? null : printedPicked > 0 && tab === 'UNPRINTED' ? (
          <PuNote tone="warn">{t.bar.printedNote(printedPicked)}</PuNote>
        ) : tab === 'UNPRINTED' && unit !== null && selectedUnprinted.length > unit ? (
          <PuNote>{t.bar.unitNote(unit)}</PuNote>
        ) : null}
        {tableShown.length === 0 && !isLoadingLots && !lots.isError ? (
          renderEmpty()
        ) : (
          <PuScrollList
            className="table"
            key={`${pickedKey ?? ''}|${String(scopedLine?.purchaseOrderLineId ?? '')}|${tab}|${String(isShowingResults)}`}
            label={tp.tabs[tab]}
            total={isShowingResults ? tableShown.length : Math.max(lotTotal, tableShown.length)}
            aside={
              tab === 'UNPRINTED' && remaining > 0 ? (
                <span className="mll-sub">{tp.notCreatedYet(remaining)}</span>
              ) : undefined
            }
            onNearEnd={() => {
              if (!isShowingResults && lots.hasNextPage && !lots.isFetching)
                void lots.fetchNextPage();
            }}
          >
            <LabelTable
              tab={tab}
              lots={tableShown}
              checked={checked}
              onToggle={toggle}
              isLocked={isLocked}
              showResults={isShowingResults}
              batch={batch}
              label={tp.tabs[tab]}
              scannedLotId={scanned?.tab === tab ? scanned.lot.lotId : null}
              defaultLotQty={pickedRow?.lotDefaults?.lotQty ?? null}
              hasMoreAfter={lots.hasNextPage}
              rowAction={
                tab === 'UNPRINTED'
                  ? (each) =>
                      isWaiting(each) && each.lastIssue === null ? (
                        <PuButton
                          size="sm"
                          disabled={isLocked || workerNo === null}
                          onClick={(event) => {
                            event.stopPropagation();
                            openRevise(each);
                          }}
                        >
                          {tp.revise.action}
                        </PuButton>
                      ) : null
                  : undefined
              }
            />
          </PuScrollList>
        )}
        {isReprintTab && !isShowingResults && selected.length > 0 ? (
          <div className="mll-reasons">
            <ReasonPicker
              reasons={reasons.data ?? []}
              isLoading={reasons.isPending}
              isError={reasons.isError}
              selected={reasonCode}
              isLocked={isLocked}
              onSelect={setReasonCode}
            />
          </div>
        ) : null}
        {barState.kind === 'reprint' && barState.blockedReason !== null ? (
          <PuNote tone="bad">{barState.blockedReason}</PuNote>
        ) : null}
        {isLoadingLots ? (
          <div className="mll-loading" role="status">
            <b>{tab === 'UNPRINTED' ? tp.loading : tp.loadingOther}</b>
            {tab === 'UNPRINTED' ? <span>{tp.loadingHint}</span> : null}
          </div>
        ) : null}
      </PuSection>
    ));

  return (
    <main className="pop-ui pu-wh mll-screen" aria-label={t.title}>
      <h1 className="mll-title">{t.title}</h1>
      <PopTopPrinter>
        <PrinterChip
          printers={printers.data}
          selected={headPrinter}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={isLocked}
          onRetry={() => {
            void printers.refetch();
          }}
          onSelect={choosePrinterName}
          showNone
          noneLabel={messages.productionResult.flow.work.printerNone}
        />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={workerNo} />
      {printerChoice.missingStoredName === null ? null : (
        <div className="mll-banner">
          <PuNote tone="warn">{t.printer.storedMissing(printerChoice.missingStoredName)}</PuNote>
        </div>
      )}

      <PuScreen
        className="mll-body"
        actionBar={
          <IssueBar
            state={barState}
            lead={lead}
            unitPicker={issueByLine || tab !== 'VOIDED' ? unitPicker : undefined}
            onIssue={requestIssue}
            onVoid={requestVoid}
            onStop={batch.stop}
            onResume={batch.resume}
            onConfirm={confirmResults}
            onRetry={retryPrint}
          />
        }
      >
        {findBar}
        <div className="mll-cols">
          {isPoFlow ? poSection : supplierSection}
          {isPoFlow ? lineSection : itemSection}
          {pairSection}
        </div>
      </PuScreen>

      <LabelDialogs work={work} />
    </main>
  );
};
