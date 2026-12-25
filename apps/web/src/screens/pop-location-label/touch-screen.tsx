import { messages } from '@omf-mes/i18n';
import { useId, useMemo, useState } from 'react';

import { hasPrintBridge } from '../../patterns/pop-print';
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
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { idsOf, racksOf, type RackGroup } from './location-layout';
import { shownNameOf } from './location-search';
import { failureTextOf, LocationPrinter, LocationReissue } from './parts';
import { useIssueCounts } from './queries';
import { MAX_TARGETS, type Location, type LocationUsage } from './types';
import { useLocationLabel } from './use-location-label';
import './uniform.css';

const t = messages.popLocationLabel;

const ALL_ZONES = 'all';
const RACKS_AT_ONCE = 30;

export const TouchLocationLabel = () => {
  const titleId = useId();
  const label = useLocationLabel();
  const {
    isBusy,
    warehouses,
    warehouseId,
    usage,
    search,
    locations,
    leaves,
    zones,
    selectedIds,
    selectedSet,
    setPicked,
    toggle,
    lastRun,
    guard,
    failures,
    unreportedCount,
  } = label;
  const [zoneKey, setZoneKey] = useState(ALL_ZONES);
  const [rackLimit, setRackLimit] = useState(RACKS_AT_ONCE);

  const openZone =
    zones.length === 1 ? zones[0] : (zones.find((zone) => zone.key === zoneKey) ?? null);
  const racks = useMemo(
    () => racksOf(openZone === null || openZone === undefined ? zones : [openZone]),
    [openZone, zones],
  );
  const shownIds = useMemo(() => idsOf(racks), [racks]);
  const shownRacks = racks.slice(0, rackLimit);
  const listCounts = useIssueCounts(useMemo(() => idsOf(shownRacks), [racks, rackLimit]));

  const isAllSelected = shownIds.length > 0 && shownIds.every((id) => selectedSet.has(id));

  const openZoneBy = (key: string): void => {
    setZoneKey(key);
    setRackLimit(RACKS_AT_ONCE);
  };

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
            label.pickOnly([]);
          }}
        >
          {t.location.clearSelection}
        </PuButton>
      )}
      <PuButton
        variant="primary"
        icon="print"
        disabled={guard !== 'ready' || isBusy}
        onClick={label.requestIssue}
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
            label.changeWarehouse(value === null ? null : Number(value));
            openZoneBy(ALL_ZONES);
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
                label.changeUsage(next);
                openZoneBy(ALL_ZONES);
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
                  label.setSearch(next);
                  openZoneBy(ALL_ZONES);
                }}
              />
            </div>
          </>
        )
      }
    >
      {hasPrintBridge() ? null : <PuNote>{t.print.noBridge}</PuNote>}
      {label.isPrinting ? <PuNote live>{t.print.pending}</PuNote> : null}
      {failures.length > 0 ? (
        <PuNote tone="warn">{failureTextOf(failures, label.locationCodeOf)}</PuNote>
      ) : null}
      {unreportedCount > 0 ? <PuNote>{t.print.reportFailed(unreportedCount)}</PuNote> : null}
      {guard === 'summaryFailed' ? (
        <PuNote
          tone="bad"
          action={
            <PuButton size="sm" onClick={label.retrySummary}>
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

      <PopWorkerMissingBanner workerNo={label.workerNo} />

      <LocationPrinter label={label} />

      <PuScreen className="ll-body" actionBar={actionBar}>
        <div className="ll-cols">
          {leftSection}
          {rightSection}
        </div>
      </PuScreen>

      <LocationReissue label={label} />
    </main>
  );
};
