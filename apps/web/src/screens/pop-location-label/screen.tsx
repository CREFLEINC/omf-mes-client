import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCols,
  PuCount,
  PuEmpty,
  PuIcon,
  PuNote,
  PuPager,
  PuScreen,
  PuSection,
  PuSeg,
  puCx,
  puToast,
  useClientPage,
  useFitCount,
  useFitTableRows,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { usePopLocationLabelEntry } from './entry-context';
import { shownNameOf } from './location-search';
import { useLocationLabelWrite, usePrintFlow, type PrintReport } from './mutations';
import { hasPrintBridge } from '../../patterns/pop-print';
import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import { toPrinterView } from '../pop-material-lot-label/types';
import {
  useIssueSummary,
  useLocations,
  usePrinters,
  useReissueReasons,
  useWarehouses,
} from './queries';
import { ReissueDialog } from './reissue-dialog';
import {
  DOCUMENT_TYPE_CODE,
  LOCATION_PAGE_SIZE,
  MAX_TARGETS,
  TARGET_TYPE_CODE,
  type DocumentIssue,
  type Location,
  type LocationUsage,
} from './types';
import './uniform.css';

const t = messages.popLocationLabel;

type LastRunMark = 'printed' | 'failed';

const announce = (reports: readonly PrintReport[]): void => {
  if (reports.length === 0 || reports.every((each) => each.attempt.kind === 'noBridge')) return;

  const printed = reports.filter((each) => each.attempt.kind === 'printed').length;
  const failed = reports.filter((each) => each.attempt.kind === 'failed').length;

  if (failed === 0) puToast(t.print.printed(printed));
  else puToast(t.print.summary(printed, failed), 'warn');
};

export const PopLocationLabelScreen = () => {
  const titleId = useId();
  const entry = usePopLocationLabelEntry();

  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  const [usage, setUsage] = useState<LocationUsage>('active');
  const [search, setSearch] = useState('');
  const [batchPage, setBatchPage] = useState(1);
  const [firstRow, setFirstRow] = useState(0);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [chosenPrinter, setChosenPrinter] = useState<string | null>(null);
  const [reasonCode, setReasonCode] = useState('');
  const [reissueAsked, setReissueAsked] = useState(false);
  const [reports, setReports] = useState<PrintReport[] | null>(null);
  const [folded, setFolded] = useState(false);
  const [lastRun, setLastRun] = useState<ReadonlyMap<number, LastRunMark>>(new Map());

  const tableFitRef = useRef<HTMLDivElement>(null);
  const pageSize = useFitTableRows(tableFitRef, { fallback: 5 });
  const pagesPerBatch = Math.ceil(LOCATION_PAGE_SIZE / pageSize);

  const warehouses = useWarehouses();
  const locations = useLocations(warehouseId, usage, search, batchPage);
  const printers = usePrinters();
  const summary = useIssueSummary(selectedIds, selectedIds.length > 0);

  const warehouseFitRef = useRef<HTMLUListElement>(null);
  const warehouseSize = useFitCount(warehouseFitRef, { fallback: 6 });
  const warehousePage = useClientPage(warehouses.data ?? [], warehouseSize);
  const currentWarehouse = warehouses.data?.find((each) => each.warehouseId === warehouseId);

  const locationItems = useMemo(() => locations.data?.items ?? [], [locations.data]);
  const locationIds = useMemo(() => locationItems.map((each) => each.locationId), [locationItems]);
  const listSummary = useIssueSummary(locationIds, locationIds.length > 0);
  const issueCountOf = useMemo(
    () => new Map((listSummary.data ?? []).map((each) => [each.targetId, each.issueCount])),
    [listSummary.data],
  );

  const reissueCount = useMemo(
    () => (summary.data ?? []).filter((each) => each.issueCount > 0).length,
    [summary.data],
  );

  const printerViews = useMemo(() => printers.data?.map(toPrinterView), [printers.data]);
  const printerName =
    chosenPrinter ??
    printers.data?.find((each) => each.printerName === terminalPrinterName())?.printerName ??
    printers.data?.find((each) => each.isDefault)?.printerName ??
    null;

  const reasons = useReissueReasons(reissueAsked);

  const seenLocations = useRef(new Map<number, Location>());

  useEffect(() => {
    for (const each of locationItems) seenLocations.current.set(each.locationId, each);
  }, [locationItems]);

  const printFlow = usePrintFlow(entry.workerNo, (record) => {
    const location = seenLocations.current.get(record.target.targetId);
    const warehouse = warehouses.data?.find((each) => each.warehouseId === location?.warehouseId);

    if (location === undefined || warehouse === undefined) return null;

    return {
      warehouseCode: warehouse.warehouseCode,
      locationCode: location.locationCode,
      aliasName: location.aliasName ?? null,
      issueSeq: record.issueSeq,
    };
  });

  const write = useLocationLabelWrite({
    workerNo: entry.workerNo ?? '',
    onSuccess: (issued: DocumentIssue[]) => {
      setReissueAsked(false);
      setReasonCode('');
      void printFlow
        .mutateAsync(issued)
        .then((result) => {
          setReports(result.reports);
          markLastRun(result.reports);
          announce(result.reports);
        })
        .catch((cause: unknown) => {
          const failed = issued.map((record) => ({
            documentIssueLogId: record.documentIssueLogId,
            targetId: record.target.targetId,
            attempt: {
              kind: 'failed' as const,
              reason: cause instanceof Error ? cause.message : String(cause),
            },
            reported: false,
          }));

          setReports(failed);
          markLastRun(failed);
          announce(failed);
        });
    },
  });

  function markLastRun(runReports: readonly PrintReport[]): void {
    const marks = new Map<number, LastRunMark>();

    for (const each of runReports) {
      if (each.attempt.kind === 'printed') marks.set(each.targetId, 'printed');
      else if (each.attempt.kind === 'failed') marks.set(each.targetId, 'failed');
    }

    setLastRun(marks);
    setSelectedIds((current) => current.filter((id) => marks.get(id) !== 'printed'));
  }

  const issue = (reissueReasonCode: string | null): void => {
    write.write({
      documentTypeCode: DOCUMENT_TYPE_CODE,
      targets: selectedIds.map((targetId) => ({ targetTypeCode: TARGET_TYPE_CODE, targetId })),
      ...(reissueReasonCode === null ? {} : { reissueReasonCode }),
      ...(printerName === null ? {} : { printerName }),
    });
  };

  type Guard =
    'ready' | 'noWorker' | 'noSelection' | 'tooMany' | 'summaryLoading' | 'summaryFailed';

  const guard = ((): Guard => {
    if (entry.workerNo === null) return 'noWorker';
    if (selectedIds.length === 0) return 'noSelection';
    if (selectedIds.length > MAX_TARGETS) return 'tooMany';
    if (summary.isError) return 'summaryFailed';
    if (summary.isPending) return 'summaryLoading';

    return 'ready';
  })();

  const onIssueClick = (): void => {
    setReports(null);

    if (reissueCount > 0) {
      setReissueAsked(true);
      setReasonCode('');

      return;
    }

    issue(null);
  };

  const total = locations.data?.total ?? 0;
  const batchCount = Math.max(1, Math.ceil(total / LOCATION_PAGE_SIZE));
  const lastBatchSize = total - (batchCount - 1) * LOCATION_PAGE_SIZE;
  const pages = Math.max(
    1,
    (batchCount - 1) * pagesPerBatch + Math.ceil(Math.max(0, lastBatchSize) / pageSize),
  );
  const localPage = Math.floor(firstRow / pageSize);
  const page = Math.min(pages, (batchPage - 1) * pagesPerBatch + localPage + 1);
  const visibleItems = locationItems.slice(localPage * pageSize, (localPage + 1) * pageSize);
  const setPage = (next: number): void => {
    const index = Math.max(0, Math.min(pages, next) - 1);

    setBatchPage(Math.floor(index / pagesPerBatch) + 1);
    setFirstRow((index % pagesPerBatch) * pageSize);
  };

  const isPageAllSelected =
    locationItems.length > 0 &&
    locationItems.every((each) => selectedIds.includes(each.locationId));

  const toggle = (locationId: number): void => {
    setSelectedIds((current) =>
      current.includes(locationId)
        ? current.filter((id) => id !== locationId)
        : [...current, locationId],
    );
    setReports(null);
  };

  const isBusy = write.isSaving || printFlow.isPending;

  const actionBar = (
    <PuActionBar label={t.issue.action}>
      <PuButton
        variant="primary"
        icon="print"
        disabled={guard !== 'ready' || isBusy}
        onClick={onIssueClick}
      >
        {selectedIds.length === 0 ? t.issue.action : t.issue.actionCount(selectedIds.length)}
      </PuButton>
    </PuActionBar>
  );

  const leftSection = (
    <PuSection
      title={t.warehouse.label}
      fold={{ label: t.warehouse.label, folded, onChange: setFolded }}
      split
    >
      {warehouses.isError ? (
        <PuNote
          tone="bad"
          action={
            <PuButton size="sm" onClick={() => void warehouses.refetch()}>
              {t.warehouse.retry}
            </PuButton>
          }
        >
          {t.warehouse.loadFailed}
        </PuNote>
      ) : warehouses.data?.length === 0 ? (
        <PuNote tone="warn">{t.warehouse.none}</PuNote>
      ) : (
        <ul
          ref={warehouseFitRef}
          className="pu-list pu-fit ll-warehouses"
          aria-label={t.warehouse.label}
        >
          {warehousePage.items.map((warehouse) => (
            <li key={warehouse.warehouseId}>
              <button
                type="button"
                className={puCx('pu-item', warehouse.warehouseId === warehouseId && 'is-selected')}
                aria-pressed={warehouse.warehouseId === warehouseId}
                disabled={isBusy}
                onClick={() => {
                  setWarehouseId(
                    warehouse.warehouseId === warehouseId ? null : warehouse.warehouseId,
                  );
                  setSearch('');
                  setSelectedIds([]);
                  setBatchPage(1);
                  setFirstRow(0);
                  setReports(null);
                  setLastRun(new Map());
                }}
              >
                <span className="ll-warehouse-name">
                  {`${warehouse.warehouseCode} ${warehouse.warehouseName}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <PuPager
        label={t.warehouse.label}
        total={warehousePage.total}
        page={warehousePage.page}
        pages={warehousePage.pages}
        onPage={warehousePage.setPage}
      />
    </PuSection>
  );

  const failures = (reports ?? []).filter((each) => each.attempt.kind === 'failed');
  const unreported = (reports ?? []).filter(
    (each) => each.attempt.kind !== 'noBridge' && !each.reported,
  );
  const locationCodeOf = (targetId: number): string =>
    seenLocations.current.get(targetId)?.locationCode ?? String(targetId);

  const rightSection = (
    <PuSection
      className="ll-right"
      title={
        currentWarehouse === undefined ? (
          t.location.heading
        ) : (
          <>
            {`${currentWarehouse.warehouseCode} · ${currentWarehouse.warehouseName}`}
            {locations.data === undefined ? null : <PuCount>{locations.data.total}</PuCount>}
          </>
        )
      }
      meta={
        warehouseId === null ? undefined : (
          <>
            <PuSeg<LocationUsage>
              label={t.location.usage.label}
              value={usage}
              onChange={(next) => {
                setUsage(next);
                setSelectedIds([]);
                setBatchPage(1);
                setFirstRow(0);
                setReports(null);
                setLastRun(new Map());
              }}
              options={[
                { value: 'active', label: t.location.usage.active, disabled: isBusy },
                { value: 'inactive', label: t.location.usage.inactive, disabled: isBusy },
                { value: 'all', label: t.location.usage.all, disabled: isBusy },
              ]}
            />
            {locationItems.length === 0 ? null : (
              <>
                <PuButton
                  size="sm"
                  disabled={isBusy}
                  onClick={() => {
                    const pageIds = locationItems.map((each) => each.locationId);
                    setSelectedIds((current) =>
                      isPageAllSelected
                        ? current.filter((id) => !pageIds.includes(id))
                        : [...new Set([...current, ...pageIds])],
                    );
                    setReports(null);
                  }}
                >
                  {isPageAllSelected
                    ? t.location.clearAll(locationItems.length)
                    : t.location.selectAll(locationItems.length)}
                </PuButton>
                <PuButton
                  size="sm"
                  disabled={selectedIds.length === 0 || isBusy}
                  onClick={() => {
                    setSelectedIds([]);
                    setReports(null);
                  }}
                >
                  {t.location.clearSelection}
                </PuButton>
              </>
            )}
          </>
        )
      }
    >
      {hasPrintBridge() ? null : <PuNote>{t.print.noBridge}</PuNote>}
      {printFlow.isPending ? <PuNote live>{t.print.pending}</PuNote> : null}
      {failures.length > 0 ? (
        <PuNote tone="warn">
          {failures
            .map((each) =>
              t.print.failedAt(
                locationCodeOf(each.targetId),
                each.attempt.kind === 'failed' ? each.attempt.reason : '',
              ),
            )
            .join(' · ')}
        </PuNote>
      ) : null}
      {unreported.length > 0 ? <PuNote>{t.print.reportFailed(unreported.length)}</PuNote> : null}
      {guard === 'summaryFailed' ? (
        <PuNote
          tone="bad"
          action={
            <PuButton size="sm" onClick={() => void summary.refetch()}>
              {t.issue.retrySummary}
            </PuButton>
          }
        >
          {t.issue.summaryFailed}
        </PuNote>
      ) : null}
      {guard === 'tooMany' ? <PuNote tone="warn">{t.location.tooMany(MAX_TARGETS)}</PuNote> : null}

      {warehouseId === null ? null : (
        <div className="ll-search">
          <PuSearchBox
            label={t.location.search}
            value={search}
            disabled={isBusy}
            onChange={(next) => {
              setSearch(next);
              setBatchPage(1);
              setFirstRow(0);
            }}
          />
        </div>
      )}

      {warehouseId === null ? (
        <PuEmpty icon="list" title={t.location.awaitingWarehouse} />
      ) : locations.isError ? (
        <PuEmpty icon="bad" title={t.location.loadFailed}>
          <PuButton onClick={() => void locations.refetch()}>{t.location.retry}</PuButton>
        </PuEmpty>
      ) : locations.isPending ? (
        <div ref={tableFitRef} className="ll-table" aria-busy="true" />
      ) : locationItems.length === 0 ? (
        <PuEmpty
          icon="box"
          title={
            search !== ''
              ? t.location.emptySearch
              : usage === 'active'
                ? t.location.emptyActive
                : usage === 'inactive'
                  ? t.location.emptyInactive
                  : t.location.empty
          }
        />
      ) : (
        <div ref={tableFitRef} className="ll-table" role="group" aria-label={t.location.heading}>
          <div className="pu-table-wrap">
            <table className="pu-table">
              <thead>
                <tr>
                  <th className="fit mid">{t.location.columnSelect}</th>
                  <th className="fit">{t.location.columnCode}</th>
                  <th>{t.location.columnName}</th>
                  <th className="fit mid">{t.location.columnState}</th>
                  <th className="fit mid">{t.location.columnCount}</th>
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((row) => {
                  const isSelected = selectedIds.includes(row.locationId);
                  const shownName = shownNameOf(row);
                  const issueCount = issueCountOf.get(row.locationId);
                  const mark = lastRun.get(row.locationId);

                  return (
                    <tr
                      key={row.locationId}
                      className={puCx(
                        isSelected && 'is-on',
                        mark === 'printed' && 'll-just-printed',
                        mark === 'failed' && 'll-just-failed',
                      )}
                      onClick={() => {
                        toggle(row.locationId);
                      }}
                    >
                      <td className="fit mid">
                        <button
                          type="button"
                          role="checkbox"
                          className="ll-box"
                          aria-checked={isSelected}
                          aria-label={t.location.choose(row.locationCode)}
                          onClick={(event) => {
                            event.stopPropagation();
                            toggle(row.locationId);
                          }}
                        >
                          {isSelected ? <PuIcon name="check" /> : null}
                        </button>
                      </td>
                      <td className="fit pu-mono ll-code" title={row.locationCode}>
                        {row.locationCode}
                      </td>
                      <td title={shownName ?? undefined}>{shownName ?? '–'}</td>
                      <td className="fit mid">
                        {row.isActive ? (
                          <PuChip tone="ok">{t.location.active}</PuChip>
                        ) : (
                          <PuChip tone="bad">{t.location.inactive}</PuChip>
                        )}
                      </td>
                      <td className="fit mid">
                        <span className="ll-count">
                          <span className="ll-count-value">
                            {issueCount === undefined ? '–' : String(issueCount)}
                          </span>
                          {mark === 'printed' ? (
                            <PuChip tone="ok">{t.location.justPrinted}</PuChip>
                          ) : mark === 'failed' ? (
                            <PuChip tone="bad">{t.location.justFailed}</PuChip>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {warehouseId === null ? null : (
        <PuPager
          label={t.location.heading}
          total={locations.data?.total ?? null}
          page={page}
          pages={pages}
          onPage={setPage}
        />
      )}
    </PuSection>
  );

  return (
    <main className="pop-ui ll-screen" aria-labelledby={titleId}>
      <h1 id={titleId} className="ll-title">
        {t.title}
      </h1>

      <PopWorkerMissingBanner workerNo={entry.workerNo} />

      <PopTopPrinter>
        <PrinterChip
          printers={printerViews}
          selected={printerViews?.find((each) => each.printerName === printerName) ?? null}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={isBusy}
          onRetry={() => void printers.refetch()}
          onSelect={setChosenPrinter}
          showNone
          noneLabel={messages.productionResult.flow.work.printerNone}
        />
      </PopTopPrinter>

      <PuScreen className="ll-body" actionBar={actionBar}>
        <PuCols variant="list">
          {leftSection}
          {rightSection}
        </PuCols>
      </PuScreen>

      {reissueAsked && (
        <ReissueDialog
          reissueCount={reissueCount}
          reasons={reasons.data ?? []}
          reasonsFailed={reasons.isError}
          value={reasonCode}
          onChange={setReasonCode}
          isSaving={write.isSaving}
          onConfirm={() => {
            issue(reasonCode);
          }}
          onClose={() => {
            setReissueAsked(false);
          }}
        />
      )}
    </main>
  );
};
