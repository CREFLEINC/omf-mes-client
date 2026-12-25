import { messages } from '@omf-mes/i18n';
import { useMemo, useRef, useState } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  PcButton,
  PcGrid,
  PcLoadFailed,
  PcSearchField,
  PcSearchTools,
  PcSection,
  PcSelect,
  pcMidColumn,
  pcPickColumn,
  pcTextColumn,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
} from '../../patterns/pop-pc';
import { hasPrintBridge } from '../../patterns/pop-print';
import { PuIcon, PuScreen } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { idsOf, placesOf, type PlacedLocation, type ZoneGroup } from './location-layout';
import { shownNameOf } from './location-search';
import { failureTextOf, LocationPrinter, LocationReissue } from './parts';
import { useIssueCounts } from './queries';
import { MAX_TARGETS, type LocationUsage } from './types';
import { useLocationLabel } from './use-location-label';
import { isInPeriod, type UnitPeriod } from '../pop-work-history/period';
import { LabelHubViews } from '../pop-label-print/hub-views';
import { PeriodField } from '../pop-work-history/period-field';

const tp = messages.popWorkHistory.period;

const t = messages.popLocationLabel;
const stock = messages.popStockInquiry;

const ALL = 'all';
const ROWS_AT_ONCE = 200;

const USAGES: readonly LocationUsage[] = ['active', 'inactive', 'all'];
const OUTPUTS = ['all', 'unprinted', 'printed'] as const;
type Output = (typeof OUTPUTS)[number];

const zoneNameOf = (zone: ZoneGroup): string =>
  zone.name === null ? t.zone.none : t.zone.name(zone.name);

const nameOrCodeOf = (location: PlacedLocation['location']): string =>
  shownNameOf(location) ?? location.locationCode;

const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

const ZoneTree = ({
  zones,
  scope,
  onScope,
}: {
  zones: readonly ZoneGroup[];
  scope: string;
  onScope: (key: string) => void;
}) => {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const node = (key: string, name: string, code: string | null, count: number) => (
    <button
      type="button"
      aria-pressed={scope === key}
      onClick={() => {
        onScope(key);
      }}
    >
      <span className="psi-tree-name">{name}</span>
      {code === null ? null : <span className="psi-note">{code}</span>}
      <span className="psi-tree-count">{count}</span>
    </button>
  );

  return (
    <ul className="psi-tree" aria-label={t.zone.heading}>
      <li>
        {node(
          ALL,
          t.zone.all,
          null,
          zones.reduce((sum, zone) => sum + idsOf(zone.racks).length, 0),
        )}
      </li>
      {zones.map((zone) => {
        const racks = zone.racks.filter((rack) => rack.kind === 'rack');
        const isOpen = openKey === zone.key;

        return (
          <li key={zone.key}>
            <button
              type="button"
              aria-pressed={scope === zone.key}
              aria-expanded={racks.length === 0 ? undefined : isOpen}
              onClick={() => {
                onScope(zone.key);
                setOpenKey(isOpen && scope === zone.key ? null : zone.key);
              }}
            >
              {racks.length === 0 ? null : <PuIcon name={isOpen ? 'chevron' : 'chevr'} />}
              <span className="psi-tree-name">{zoneNameOf(zone)}</span>
              <span className="psi-tree-count">{idsOf(zone.racks).length}</span>
            </button>
            {isOpen && racks.length > 0 ? (
              <ul>
                {racks.map((rack) => (
                  <li key={rack.key} className="is-child">
                    {node(rack.key, rack.name, rack.code, idsOf([rack]).length)}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
};

export const PcLocationLabel = () => {
  const label = useLocationLabel();
  const { isBusy, warehouses, warehouseId, zones, selectedSet, selectedIds, guard, failures } =
    label;
  const searchRef = useRef<HTMLInputElement>(null);
  const [scope, setScope] = useState(ALL);
  const [output, setOutput] = useState<Output>('all');
  const [dates, setDates] = useState<UnitPeriod | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [rowLimit, setRowLimit] = useState(ROWS_AT_ONCE);

  const places = useMemo(() => placesOf(zones), [zones]);
  const isScopeKnown = places.some((each) => each.zone.key === scope || each.rack.key === scope);
  const shownScope = isScopeKnown ? scope : ALL;
  const inScope = useMemo(
    () =>
      shownScope === ALL
        ? places
        : places.filter((each) => each.zone.key === shownScope || each.rack.key === shownScope),
    [places, shownScope],
  );
  const issues = useIssueCounts(
    useMemo(() => inScope.map((each) => each.location.locationId), [inScope]),
  );
  const byOutput =
    output === 'all'
      ? inScope
      : inScope.filter(({ location }) => {
          const count = issues.countOf.get(location.locationId);

          return count !== undefined && count > 0 === (output === 'printed');
        });
  const rows =
    dates === null
      ? byOutput
      : byOutput.filter(({ location }) =>
          isInPeriod(issues.summaryOf.get(location.locationId)?.lastIssuedAt, dates),
        );
  const shownRows = rows.slice(0, rowLimit);
  const rowIds = rows.map((each) => each.location.locationId);
  const unprintedIds = rowIds.filter((id) => issues.countOf.get(id) === 0);
  const isAllOn = rowIds.length > 0 && rowIds.every((id) => selectedSet.has(id));

  const restart = (): void => {
    setCursor(null);
    setRowLimit(ROWS_AT_ONCE);
  };

  const loadMore = (): void => {
    if (rowLimit < rows.length) setRowLimit((limit) => limit + ROWS_AT_ONCE);
  };

  const submit = (): void => {
    if (isBusy) return;
    void label.locations.refetch();
    searchRef.current?.select();
  };

  const reset = (): void => {
    label.changeWarehouse(null);
    label.changeUsage('active');
    setOutput('all');
    setDates(null);
    setScope(ALL);
    restart();
  };

  const toggle = (id: number): void => {
    setCursor(id);
    if (!isBusy) label.toggle(id);
  };

  usePcShortcuts({ F8: submit, F9: label.requestIssue });
  usePcRowKeys({
    ids: rowIds,
    current: cursor,
    onMove: (id, index) => {
      setCursor(id);
      if (index >= rowLimit - 5) loadMore();
    },
    onToggle: toggle,
  });

  const columns: PcColumn<PlacedLocation>[] = [
    pcPickColumn({
      allLabel: t.pc.pickAll,
      isAllOn,
      onToggleAll: () => {
        label.setPicked(rowIds, !isAllOn);
      },
      labelOf: ({ location }) => t.location.choose(location.locationCode),
      isOn: ({ location }) => selectedSet.has(location.locationId),
      isLocked: isBusy,
      onToggle: ({ location }) => {
        toggle(location.locationId);
      },
    }),
    pcMidColumn('no', stock.columns.no, 52, (_row, index) => index + 1),
    {
      key: 'name',
      header: t.pc.name,
      title: ({ location }) => nameOrCodeOf(location),
      render: ({ location }) => <b>{nameOrCodeOf(location)}</b>,
    },
    pcTextColumn('zone', t.pc.zone, 130, ({ zone }) =>
      zone.name === null ? stock.none : zoneNameOf(zone),
    ),
    pcTextColumn('rack', t.pc.rack, 130, ({ rack }) =>
      rack.kind === 'rack' ? rack.name : stock.none,
    ),
    pcMidColumn('level', t.pc.level, 60, ({ level }) => level ?? stock.none),
    pcMidColumn('count', t.pc.count, 90, ({ location }) => {
      const count = issues.countOf.get(location.locationId);

      return count === 0 ? <span className="psi-new">{t.pc.unprinted}</span> : (count ?? '–');
    }),
    pcMidColumn('lastIssuedAt', t.pc.lastIssuedAt, 120, ({ location }) => {
      const at = issues.summaryOf.get(location.locationId)?.lastIssuedAt;

      return at === undefined || at === null ? stock.none : shortAt(at);
    }),
    pcMidColumn('outcome', t.pc.outcome, 104, ({ location }) => {
      const outcome = issues.summaryOf.get(location.locationId)?.lastPrintOutcome;

      return outcome === undefined || outcome === null ? (
        stock.none
      ) : (
        <span className={outcome === 'FAILED' ? 'psi-bad' : undefined}>
          {t.pc.outcomes[outcome]}
        </span>
      );
    }),
    pcMidColumn('active', t.pc.usage, 84, ({ location }) =>
      location.isActive ? t.pc.active : t.location.inactive,
    ),
  ];

  const problem =
    failures.length > 0
      ? failureTextOf(failures, label.locationCodeOf)
      : guard === 'tooMany'
        ? t.location.tooMany(MAX_TARGETS)
        : guard === 'summaryFailed'
          ? t.issue.summaryFailed
          : label.unreportedCount > 0
            ? t.print.reportFailed(label.unreportedCount)
            : hasPrintBridge()
              ? null
              : t.print.noBridge;

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <LocationPrinter label={label} />
      <PopWorkerMissingBanner workerNo={label.workerNo} />

      <PuScreen className="psi-body is-single">
        <div className="psi-cond">
          <LabelHubViews current="location" isLocked={isBusy} />
          <label className="psi-cell">
            {t.warehouse.label}
            <select
              className="psi-input psi-wh"
              value={warehouseId ?? ''}
              disabled={isBusy || warehouses.isError}
              onChange={(event) => {
                label.changeWarehouse(Number(event.target.value));
                setScope(ALL);
                restart();
              }}
            >
              {warehouseId === null ? <option value="">{t.warehouse.placeholder}</option> : null}
              {(warehouses.data ?? []).map((each) => (
                <option key={each.warehouseId} value={each.warehouseId}>
                  {`${each.warehouseCode} ${each.warehouseName}`}
                </option>
              ))}
            </select>
          </label>
          <PcSelect
            label={t.pc.usage}
            value={label.usage}
            options={USAGES.map((value) => ({ value, text: t.location.usage[value] }))}
            isLocked={isBusy}
            onChange={(next) => {
              label.changeUsage(next);
              restart();
            }}
          />
          <PcSelect
            label={t.pc.output}
            value={output}
            options={OUTPUTS.map((value) => ({ value, text: t.pc.outputs[value] }))}
            isLocked={isBusy}
            onChange={(next) => {
              setOutput(next);
              restart();
            }}
          />
          <PeriodField
            label={tp.by.labelIssued}
            value={dates}
            isLocked={isBusy}
            onChange={(next) => {
              setDates(next);
              restart();
            }}
            onAll={() => {
              setDates(null);
              restart();
            }}
          />
          <PcSearchField
            label={stock.search.label}
            placeholder={t.location.search}
            value={label.search}
            inputRef={searchRef}
            isLocked={isBusy}
            onChange={(next) => {
              label.setSearch(next);
              setScope(ALL);
              restart();
            }}
            onSubmit={submit}
          />
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            isLocked={isBusy}
            onReset={reset}
            onSubmit={submit}
          />
        </div>

        <div className="psi-cols is-locations">
          <PcSection title={t.zone.heading}>
            <ZoneTree
              zones={zones}
              scope={shownScope}
              onScope={(key) => {
                setScope(key);
                restart();
              }}
            />
          </PcSection>

          <PcSection
            title={t.location.heading}
            head={
              <>
                {label.locations.data === undefined ? null : (
                  <span className="psi-note">{t.pc.rows(rows.length)}</span>
                )}
                {problem === null ? null : (
                  <span className="psi-note is-error" role="alert" title={problem}>
                    {problem}
                  </span>
                )}
                {guard === 'summaryFailed' ? (
                  <PcButton onClick={label.retrySummary}>{t.issue.retrySummary}</PcButton>
                ) : null}
              </>
            }
            tools={
              <>
                <span className="psi-note" role="status">
                  {label.isPrinting
                    ? t.print.pending
                    : label.workerNo === null
                      ? stock.bar.worker
                      : selectedIds.length === 0
                        ? null
                        : t.pc.picked(selectedIds.length)}
                </span>
                {selectedIds.length === 0 ? null : (
                  <PcButton
                    disabled={isBusy}
                    onClick={() => {
                      label.pickOnly([]);
                    }}
                  >
                    {t.location.clearSelection}
                  </PcButton>
                )}
                <PcButton
                  disabled={isBusy || issues.isPending || unprintedIds.length === 0}
                  onClick={() => {
                    label.pickOnly(unprintedIds);
                  }}
                >
                  {t.pc.pickUnprinted}
                </PcButton>
                <PcButton
                  isPrimary
                  shortcut="F9"
                  disabled={guard !== 'ready' || isBusy}
                  onClick={label.requestIssue}
                >
                  {selectedIds.length === 0
                    ? t.issue.action
                    : t.issue.actionCount(selectedIds.length)}
                </PcButton>
              </>
            }
          >
            <PcGrid
              key={`${String(warehouseId)}|${label.usage}|${output}|${shownScope}|${label.search}`}
              label={t.location.heading}
              storageKey="omf-mes:pop-pc:columns:location-label"
              columns={columns}
              rows={shownRows}
              rowKey={({ location }) => String(location.locationId)}
              isCurrent={({ location }) => location.locationId === cursor}
              isCursor
              revealKey={cursor}
              rowClass={({ location }) => selectedSet.has(location.locationId) && 'is-picked'}
              isLoading={
                warehouseId !== null &&
                (label.locations.isPending || (output !== 'all' && issues.isPending))
              }
              onRowClick={({ location }) => {
                toggle(location.locationId);
              }}
              onNearEnd={loadMore}
              empty={
                warehouses.isError ? (
                  <PcLoadFailed
                    title={t.warehouse.loadFailed}
                    retryLabel={t.warehouse.retry}
                    onRetry={() => void warehouses.refetch()}
                  />
                ) : label.locations.isError || issues.isError ? (
                  <PcLoadFailed
                    title={t.location.loadFailed}
                    retryLabel={t.location.retry}
                    onRetry={() => {
                      if (label.locations.isError) void label.locations.refetch();
                      issues.refetch();
                    }}
                  />
                ) : warehouseId === null ? (
                  t.pc.awaitingWarehouse
                ) : dates !== null ? (
                  tp.empty
                ) : label.search !== '' || output !== 'all' ? (
                  t.location.emptySearch
                ) : label.usage === 'active' ? (
                  t.location.emptyActive
                ) : label.usage === 'inactive' ? (
                  t.location.emptyInactive
                ) : (
                  t.location.empty
                )
              }
            />
          </PcSection>
        </div>
      </PuScreen>

      <LocationReissue label={label} />
    </main>
  );
};
