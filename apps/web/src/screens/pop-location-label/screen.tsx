import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { PopSelect } from '../../patterns/pop-select';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuEmpty,
  PuNote,
  PuPickTile,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  puCx,
  puToast,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { usePopLocationLabelEntry } from './entry-context';
import { buildZones, idsOf, racksOf, type RackGroup } from './location-layout';
import { shownNameOf } from './location-search';
import { useLocationLabelWrite, usePrintFlow, type PrintReport } from './mutations';
import { hasPrintBridge } from '../../patterns/pop-print';
import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import { toPrinterView } from '../pop-material-lot-label/types';
import {
  useIssueCounts,
  useLocations,
  usePrinters,
  useReissueReasons,
  useWarehouses,
} from './queries';
import { ReissueDialog } from './reissue-dialog';
import {
  DOCUMENT_TYPE_CODE,
  MAX_TARGETS,
  TARGET_TYPE_CODE,
  type DocumentIssue,
  type Location,
  type LocationUsage,
} from './types';
import './uniform.css';

const t = messages.popLocationLabel;

const ALL_ZONES = 'all';
const RACKS_AT_ONCE = 30;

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

  const { warehouseId: terminalWarehouseId = null } = usePopIdentity();
  const [chosenWarehouseId, setChosenWarehouseId] = useState<number | null>(null);
  const [zoneKey, setZoneKey] = useState(ALL_ZONES);
  const [rackLimit, setRackLimit] = useState(RACKS_AT_ONCE);
  const [usage, setUsage] = useState<LocationUsage>('active');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [chosenPrinter, setChosenPrinter] = useState<string | null>(null);
  const [reasonCode, setReasonCode] = useState('');
  const [reissueAsked, setReissueAsked] = useState(false);
  const [reports, setReports] = useState<PrintReport[] | null>(null);
  const [lastRun, setLastRun] = useState<ReadonlyMap<number, LastRunMark>>(new Map());

  const warehouses = useWarehouses();
  const warehouseId =
    chosenWarehouseId ??
    warehouses.data?.find((each) => each.warehouseId === terminalWarehouseId)?.warehouseId ??
    null;
  const locations = useLocations(warehouseId, usage, search);
  const printers = usePrinters();
  const summary = useIssueCounts(selectedIds);

  const leaves = useMemo(() => locations.data?.leaves ?? [], [locations.data]);
  const zones = useMemo(
    () => buildZones(locations.data?.all ?? [], leaves),
    [locations.data, leaves],
  );
  const openZone =
    zones.length === 1 ? zones[0] : (zones.find((zone) => zone.key === zoneKey) ?? null);
  const racks = useMemo(
    () => racksOf(openZone === null || openZone === undefined ? zones : [openZone]),
    [openZone, zones],
  );
  const shownIds = useMemo(() => idsOf(racks), [racks]);
  const shownRacks = racks.slice(0, rackLimit);
  const listCounts = useIssueCounts(useMemo(() => idsOf(shownRacks), [racks, rackLimit]));

  const selectedSet = new Set(selectedIds);
  const reissueCount = [...summary.countOf.values()].filter((count) => count > 0).length;

  const printerViews = useMemo(() => printers.data?.map(toPrinterView), [printers.data]);
  const printerName =
    chosenPrinter ??
    printers.data?.find((each) => each.printerName === terminalPrinterName())?.printerName ??
    printers.data?.find((each) => each.isDefault)?.printerName ??
    null;

  const reasons = useReissueReasons(reissueAsked);

  const seenLocations = useRef(new Map<number, Location>());

  useEffect(() => {
    for (const each of leaves) seenLocations.current.set(each.locationId, each);
  }, [leaves]);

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

  const isAllSelected = shownIds.length > 0 && shownIds.every((id) => selectedSet.has(id));

  const resetList = (): void => {
    setZoneKey(ALL_ZONES);
    setRackLimit(RACKS_AT_ONCE);
    setSelectedIds([]);
    setReports(null);
    setLastRun(new Map());
  };

  const openZoneBy = (key: string): void => {
    setZoneKey(key);
    setRackLimit(RACKS_AT_ONCE);
  };

  const setPicked = (ids: readonly number[], on: boolean): void => {
    const target = new Set(ids);

    setSelectedIds((current) =>
      on
        ? [...new Set([...current, ...ids])]
        : current.filter((locationId) => !target.has(locationId)),
    );
    setReports(null);
  };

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
    <PuActionBar
      label={t.issue.action}
      lead={
        <span className="pu-lead">
          {selectedIds.length === 0 ? t.issue.awaiting : t.issue.picked(selectedIds.length)}
        </span>
      }
    >
      {selectedIds.length === 0 ? null : (
        <PuButton
          disabled={isBusy}
          onClick={() => {
            setSelectedIds([]);
            setReports(null);
          }}
        >
          {t.location.clearSelection}
        </PuButton>
      )}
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

  const zoneButton = (key: string, name: string, code: string | null, ids: readonly number[]) => {
    const isOpen = key === (openZone?.key ?? ALL_ZONES);
    const picked = ids.filter((id) => selectedSet.has(id)).length;

    return (
      <li key={key} data-scroll-row={key}>
        <button
          type="button"
          className={puCx('pu-item ll-zone', isOpen && 'is-selected')}
          aria-pressed={isOpen}
          onClick={() => {
            openZoneBy(key);
          }}
        >
          <span className="name">
            <b>{name}</b>
            {code === null ? null : <span>{code}</span>}
          </span>
          <span className={picked > 0 ? 'll-picked' : undefined}>
            {picked > 0 ? t.zone.picked(picked) : t.zone.count(ids.length)}
          </span>
        </button>
      </li>
    );
  };

  const leftSection = (
    <PuSection className="ll-left" label={t.zone.heading}>
      <div className="pu-field">
        <span className="pu-label" id={`${titleId}-warehouse`}>
          {t.warehouse.label}
        </span>
        <PopSelect
          aria-labelledby={`${titleId}-warehouse`}
          placeholder={t.warehouse.placeholder}
          value={warehouseId === null ? null : String(warehouseId)}
          disabled={isBusy || warehouses.isError}
          options={(warehouses.data ?? []).map((each) => ({
            value: String(each.warehouseId),
            label: `${each.warehouseCode} ${each.warehouseName}`,
          }))}
          onChange={(value) => {
            setChosenWarehouseId(value === null ? null : Number(value));
            setSearch('');
            resetList();
          }}
        />
      </div>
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
      ) : null}
      {zones.length === 0 ? null : (
        <>
          <h2 className="ll-zone-title">
            {t.zone.heading}
            <span>{t.zone.total(leaves.length)}</span>
          </h2>
          <PuScrollList label={t.zone.heading} unit={t.zone.unit} revealKey={openZone?.key ?? null}>
            <ul className="pu-list ll-zones" aria-label={t.zone.heading}>
              {zones.length === 1
                ? null
                : zoneButton(ALL_ZONES, t.zone.all, null, idsOf(racksOf(zones)))}
              {zones.map((zone) =>
                zoneButton(
                  zone.key,
                  zone.name === null ? t.zone.none : t.zone.name(zone.name),
                  zone.code,
                  idsOf(zone.racks),
                ),
              )}
            </ul>
          </PuScrollList>
        </>
      )}
    </PuSection>
  );

  const failures = (reports ?? []).filter((each) => each.attempt.kind === 'failed');
  const unreported = (reports ?? []).filter(
    (each) => each.attempt.kind !== 'noBridge' && !each.reported,
  );
  const locationCodeOf = (targetId: number): string =>
    seenLocations.current.get(targetId)?.locationCode ?? String(targetId);

  const tileOf = (row: Location) => {
    const mark = lastRun.get(row.locationId);
    const count = listCounts.countOf.get(row.locationId);
    const shownName = shownNameOf(row);

    return (
      <PuPickTile
        key={row.locationId}
        checked={selectedSet.has(row.locationId)}
        label={t.location.choose(row.locationCode)}
        disabled={isBusy}
        className={puCx(
          'll-tile',
          mark === 'printed' && 'll-just-printed',
          mark === 'failed' && 'll-just-failed',
        )}
        onToggle={() => {
          toggle(row.locationId);
        }}
      >
        <b>{shownName ?? row.locationCode}</b>
        {shownName === null ? null : <span className="ll-code">{row.locationCode}</span>}
        <span className="ll-state">
          {mark === 'printed' ? (
            <PuChip tone="ok">{t.location.justPrinted}</PuChip>
          ) : mark === 'failed' ? (
            <PuChip tone="bad">{t.location.justFailed}</PuChip>
          ) : null}
          {row.isActive ? null : <PuChip tone="warn">{t.location.inactive}</PuChip>}
          <span className={count === 0 ? 'll-new' : undefined}>
            {count === undefined
              ? '–'
              : count === 0
                ? t.location.neverPrinted
                : t.location.printCount(count)}
          </span>
        </span>
      </PuPickTile>
    );
  };

  const rackCard = (rack: RackGroup) => {
    const ids = idsOf([rack]);
    const isOn = ids.every((id) => selectedSet.has(id));
    const name =
      rack.kind === 'loose'
        ? t.rack.none
        : rack.kind === 'zone'
          ? t.zone.name(rack.name)
          : t.rack.name(rack.name);

    return (
      <section key={rack.key} data-scroll-row={rack.key} className="ll-rack" aria-label={name}>
        <header>
          <h3>{name}</h3>
          {rack.code === null || rack.kind === 'loose' ? null : <span>{rack.code}</span>}
          <PuButton
            size="sm"
            disabled={isBusy}
            aria-label={t.rack.toggleOf(name, isOn, ids.length)}
            onClick={() => {
              setPicked(ids, !isOn);
            }}
          >
            {isOn ? t.location.clearSelection : t.rack.selectAll(ids.length)}
          </PuButton>
        </header>
        {rack.rows.map((row) => (
          <div key={row.key} className="ll-level">
            {row.level === null ? null : (
              <span className="ll-level-name">{t.rack.level(row.level)}</span>
            )}
            <div className="ll-tiles">{row.items.map(tileOf)}</div>
          </div>
        ))}
      </section>
    );
  };

  const rightSection = (
    <PuSection
      className="ll-right"
      title={
        openZone === undefined || openZone === null
          ? t.location.heading
          : openZone.name === null
            ? t.zone.none
            : t.zone.name(openZone.name)
      }
      head={
        shownIds.length === 0 ? undefined : (
          <PuButton
            size="sm"
            disabled={isBusy}
            onClick={() => {
              setPicked(shownIds, !isAllSelected);
            }}
          >
            {isAllSelected
              ? t.location.clearAll(shownIds.length)
              : t.location.selectAll(shownIds.length)}
          </PuButton>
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
                resetList();
              }}
              options={[
                { value: 'active', label: t.location.usage.active, disabled: isBusy },
                { value: 'inactive', label: t.location.usage.inactive, disabled: isBusy },
                { value: 'all', label: t.location.usage.all, disabled: isBusy },
              ]}
            />
            <div className="ll-search">
              <PuSearchBox
                bare
                label={t.location.search}
                value={search}
                disabled={isBusy}
                onChange={(next) => {
                  setSearch(next);
                  openZoneBy(ALL_ZONES);
                }}
              />
            </div>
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
            <PuButton size="sm" onClick={summary.refetch}>
              {t.issue.retrySummary}
            </PuButton>
          }
        >
          {t.issue.summaryFailed}
        </PuNote>
      ) : null}
      {guard === 'tooMany' ? <PuNote tone="warn">{t.location.tooMany(MAX_TARGETS)}</PuNote> : null}

      {warehouseId === null ? (
        <PuEmpty icon="list" title={t.location.awaitingWarehouse} />
      ) : locations.isError ? (
        <PuEmpty icon="bad" title={t.location.loadFailed}>
          <PuButton onClick={() => void locations.refetch()}>{t.location.retry}</PuButton>
        </PuEmpty>
      ) : locations.isPending ? (
        <div className="ll-loading" aria-busy="true" />
      ) : leaves.length === 0 ? (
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
        <PuScrollList
          key={`${String(warehouseId)}|${usage}|${search}|${openZone?.key ?? ALL_ZONES}`}
          label={t.location.heading}
          unit={t.rack.unit}
          total={racks.length}
          onNearEnd={() => {
            if (rackLimit < racks.length) setRackLimit((limit) => limit + RACKS_AT_ONCE);
          }}
        >
          <div className="ll-racks">{shownRacks.map(rackCard)}</div>
        </PuScrollList>
      )}
    </PuSection>
  );

  return (
    <main className="pop-ui pu-wh ll-screen" aria-labelledby={titleId}>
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
        <div className="ll-cols">
          {leftSection}
          {rightSection}
        </div>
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
