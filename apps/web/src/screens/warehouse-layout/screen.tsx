import { AlertBanner, Button, Checkbox, Chip, EmptyState, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { MarkerOverlay, type OverlayMarker } from '@omf-mes/ui';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { useMasterDataPlant, useOnMasterDataPlantChange } from '../../patterns/master-data-plant';
import { BoardFrame } from '../../patterns/board-frame';
import { InfoTip } from '../../patterns/info-tip';
import { locationMarkerLabel, locationOptionLabel } from '../../patterns/location-label';
import { initialExpandedLocationIds } from '../../patterns/location-tree';
import { useSession } from '../../patterns/session';
import { Select } from '../../patterns/select';
import {
  defaultWarehouseFilters,
  useWarehouseFilterOptions,
  WarehouseFilterBar,
  type WarehouseFilters,
} from '../../patterns/warehouse-filter-bar';
import type { LayoutDraft } from './layout-draft';
import { LayoutEditorDialog } from './layout-editor-dialog';
import { LoadErrorBanner } from './load-error-banner';
import { LocationList } from './location-list';
import { useUomOptions } from '../stock-status/lookups';
import { lookupNote, useWarehouseOptions } from './lookups';
import { buildLocationStock } from './location-stock';
import { highlightTarget, splitPlaceable, useKnownLocations } from './placeable';
import {
  useDrawingContent,
  useLayout,
  useLocations,
  useLocationStock,
  useQualityStatusNames,
} from './queries';
import { StockTable } from './stock-table';
import type { LocationView, SelectOption } from './types';
import { useObjectUrl } from './use-object-url';

const t = messages.warehouseLayout;

const EMPTY_MARKERS: LayoutDraft = [];
const EMPTY_LOCATIONS: LocationView[] = [];
const NO_EXPANDED_IDS: ReadonlySet<number> = new Set();

const EDIT_PERMISSION = 'W-CO-08';

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

export const WarehouseLayoutScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { session } = useSession();
  const canEdit =
    session?.permissions === undefined || session.permissions.includes(EDIT_PERMISSION);

  const warehouseParam = searchParams.get('warehouse') ?? '';
  const warehouseId = isPositiveInteger(warehouseParam) ? Number(warehouseParam) : null;

  const [includeInactive, setIncludeInactive] = useState(false);
  const locationParam = searchParams.get('location') ?? '';
  const [selectedLocation, setSelectedLocation] = useState<number | null>(() =>
    isPositiveInteger(locationParam) ? Number(locationParam) : null,
  );
  const [flash, setFlash] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const warehouseNoteId = useId();

  const [filters, setFilters] = useState<WarehouseFilters>(defaultWarehouseFilters);
  const plant = useMasterDataPlant(filters.plantId);
  const filterOptions = useWarehouseFilterOptions(filters);
  const warehouses = useWarehouseOptions({ ...filters, plantId: plant.plantId }, !plant.isChecking);
  const seenWarehouseLabels = useRef(new Map<string, string>());
  for (const entry of warehouses.entries) seenWarehouseLabels.current.set(entry.value, entry.label);
  const layout = useLayout(warehouseId);
  const locations = useLocations(warehouseId, includeInactive);

  const serverMarkers = layout.data?.markers ?? EMPTY_MARKERS;
  const rows = locations.data ?? EMPTY_LOCATIONS;
  const knownLocations = useKnownLocations(warehouseId, rows);
  const markers = useMemo(
    () => splitPlaceable(serverMarkers, knownLocations).kept,
    [serverMarkers, knownLocations],
  );
  const placedIds = useMemo(() => new Set(markers.map((marker) => marker.locationId)), [markers]);
  const highlighted = highlightTarget(selectedLocation, markers, knownLocations);

  const stock = useLocationStock(warehouseId);
  const uomLookup = useUomOptions();
  const qualityStatusName = useQualityStatusNames();
  const stockData = stock.data;
  const locationStock = useMemo(
    () =>
      stockData === undefined
        ? null
        : buildLocationStock(stockData.items, rows, stockData.truncated),
    [stockData, rows],
  );
  const shownStock = stock.isError ? null : locationStock;
  const selectedStockRows = useMemo(
    () =>
      shownStock === null || selectedLocation === null
        ? null
        : shownStock.rowsFor(selectedLocation),
    [shownStock, selectedLocation],
  );

  const [expansion, setExpansion] = useState<{
    warehouseId: number;
    ids: ReadonlySet<number>;
  } | null>(null);

  if (
    locations.data !== undefined &&
    warehouseId !== null &&
    expansion?.warehouseId !== warehouseId
  ) {
    setExpansion({ warehouseId, ids: initialExpandedLocationIds(locations.data) });
  }

  const expandedIds = expansion?.ids ?? NO_EXPANDED_IDS;
  const drawingAttachmentId = layout.data?.drawingAttachmentId ?? null;

  const editParam = searchParams.get('edit') === '1';
  useEffect(() => {
    if (!editParam || (warehouseId !== null && layout.isPending)) return;
    const next = new URLSearchParams(searchParams);
    next.delete('edit');
    setSearchParams(next, { replace: true });
    if (canEdit && !layout.isError && warehouseId !== null) setEditing(true);
  }, [
    editParam,
    layout.isPending,
    layout.isError,
    canEdit,
    warehouseId,
    searchParams,
    setSearchParams,
  ]);

  const drawingContent = useDrawingContent(drawingAttachmentId);
  const drawingSrc = useObjectUrl(drawingContent.data);

  const selectWarehouse = (value: string): void => {
    const params = new URLSearchParams();

    if (value !== '') params.set('warehouse', value);
    setSearchParams(params);
    setFlash(null);
    setSelectedLocation(null);
  };

  useOnMasterDataPlantChange(plant, () => {
    if (editing) return;
    selectWarehouse('');
    setFilters((previous) => ({ ...previous, plantId: '' }));
  });

  const nameOf = (locationId: number): string => {
    const found = rows.find((row) => row.locationId === locationId);

    return found === undefined ? t.locations.unknown(locationId) : locationOptionLabel(found);
  };

  const markerNames = (locationId: number): { label: string; ariaLabel?: string } => {
    const found = rows.find((row) => row.locationId === locationId);
    if (found === undefined) return { label: t.locations.unknown(locationId) };
    const label = locationMarkerLabel(found);

    return label === found.locationCode
      ? { label }
      : { label, ariaLabel: `${found.locationCode} ${label}` };
  };

  const overlayMarkers: OverlayMarker[] = markers.map((marker) => ({
    id: String(marker.locationId),
    x: marker.x,
    y: marker.y,
    ...markerNames(marker.locationId),
    selected: marker.locationId === highlighted,
    width: marker.width,
    height: marker.height,
    rotation: marker.rotation,
    ...(shownStock === null
      ? {}
      : {
          tone: shownStock.stockedLocationIds.has(marker.locationId)
            ? ('default' as const)
            : ('muted' as const),
        }),
  }));

  const pickLocation = (locationId: number): void => {
    setSelectedLocation(locationId);
  };

  const warehouseNote = lookupNote(warehouses, t.warehouse.lookupFailed);

  const toOptions = (entries: { value: string; label: string }[]): SelectOption[] => {
    const options = entries.map((entry) => ({ value: entry.value, label: entry.label }));
    const keptLabel = seenWarehouseLabels.current.get(warehouseParam);

    return warehouseParam === '' ||
      keptLabel === undefined ||
      options.some((option) => option.value === warehouseParam)
      ? options
      : [...options, { value: warehouseParam, label: keptLabel }];
  };

  const warehouseLabel = seenWarehouseLabels.current.get(warehouseParam) ?? warehouseParam;

  const drawingPlaceholder: ReactNode =
    drawingAttachmentId === null ? (
      t.map.noDrawing
    ) : drawingContent.isError ? (
      <span>
        {t.map.drawingLoadFailed}{' '}
        <Button
          variant="outlined"
          size="sm"
          onClick={() => {
            void drawingContent.refetch();
          }}
        >
          {t.map.drawingRetry}
        </Button>
      </span>
    ) : (
      t.map.drawingLoading
    );

  return (
    <>
      <BoardFrame
        splitKey="omf-mes:warehouse-layout:split"
        initialRatio={0.45}
        splitter={{ label: t.splitter, collapseLabel: t.listCollapse, expandLabel: t.listExpand }}
        list={{
          label: t.panes.locations,
          count: warehouseId === null || locations.data === undefined ? undefined : rows.length,
          content:
            (
              <>
                <WarehouseFilterBar
                  appliedFilters={filters}
                  onApplyFilters={setFilters}
                  plantOptions={filterOptions.plantOptions}
                  plant={plant}
                  warehouseTypeOptions={filterOptions.warehouseTypeOptions}
                  showSearch={false}
                  afterType={
                    <div className="warehouse-filter-select is-wide">
                      <Select
                        aria-label={t.warehouse.select}
                        aria-describedby={warehouseNote === undefined ? undefined : warehouseNoteId}
                        options={toOptions(warehouses.entries)}
                        value={warehouseParam === '' ? null : warehouseParam}
                        placeholder={t.warehouse.selectPlaceholder}
                        disabled={editing}
                        onChange={selectWarehouse}
                      />
                    </div>
                  }
                  extra={
                    <Checkbox
                      checked={includeInactive}
                      disabled={editing}
                      onChange={(event) => {
                        setIncludeInactive(event.target.checked);
                      }}
                    >
                      {t.locations.includeInactive}
                    </Checkbox>
                  }
                  note={
                    warehouseNote === undefined ? undefined : (
                      <span id={warehouseNoteId} className="field-note">
                        {warehouseNote}
                      </span>
                    )
                  }
                />

                {warehouseId === null ? (
                  <EmptyState size="sm" title={t.warehouse.emptyTitle} />
                ) : locations.isError ? (
                  <LoadErrorBanner
                    error={locations.error}
                    onRetry={() => {
                      void locations.refetch();
                    }}
                  />
                ) : locations.isPending ? (
                  <Skeleton variant="rect" height="12rem" />
                ) : (
                  <LocationList
                    locations={rows}
                    isPlaced={(locationId) => placedIds.has(locationId)}
                    selectedLocationId={selectedLocation}
                    onPick={pickLocation}
                    onUnpick={() => {
                      setSelectedLocation(null);
                    }}
                    expandedIds={expandedIds}
                    onExpandedChange={(ids) => {
                      setExpansion((prev) => (prev === null ? prev : { ...prev, ids }));
                    }}
                    empty={
                      <EmptyState
                        size="sm"
                        live
                        title={t.locations.emptyTitle}
                        description={t.locations.emptyGuide(messages.warehouseLocation.title)}
                      />
                    }
                  />
                )}
              </>
            ),
        }}
        detail={{
          label: t.panes.map,
          content:
            warehouseId === null ? null : (
              <>
                <div className="pane-heading-row">
                  <h2 className="pane-title">{t.panes.map}</h2>
                  {canEdit && (
                    <Button
                      variant="outlined"
                      disabled={layout.isPending || layout.isError}
                      onClick={() => {
                        setFlash(null);
                        setEditing(true);
                      }}
                    >
                      {t.editor.open}
                    </Button>
                  )}
                </div>
                {flash !== null && (
                  <div className="banner-slot">
                    <AlertBanner
                      variant="success"
                      onDismiss={() => {
                        setFlash(null);
                      }}
                      dismissLabel={messages.common.close}
                    >
                      {flash}
                    </AlertBanner>
                  </div>
                )}

                {layout.isError ? (
                  <LoadErrorBanner
                    error={layout.error}
                    onRetry={() => {
                      void layout.refetch();
                    }}
                  />
                ) : layout.isPending ? (
                  <Skeleton variant="rect" height="16rem" />
                ) : (
                  <div className="drawing-stage">
                    <MarkerOverlay
                      src={drawingSrc}
                      imageLabel={t.map.imageLabel}
                      markers={overlayMarkers}
                      placeholder={drawingPlaceholder}
                      readOnly
                      onSelect={(id) => {
                        pickLocation(Number(id));
                      }}
                      describePosition={t.map.markerPosition}
                      describeMove={t.map.markerMoved}
                    />
                  </div>
                )}

                {stock.isError ? (
                  <div className="banner-slot">
                    <AlertBanner
                      variant="error"
                      action={
                        <Button
                          variant="outlined"
                          size="sm"
                          onClick={() => {
                            void stock.refetch();
                          }}
                        >
                          {t.stock.retry}
                        </Button>
                      }
                    >
                      {t.stock.loadFailed}
                    </AlertBanner>
                  </div>
                ) : (
                  shownStock !== null && (
                    <p className="layout-stock-legend">
                      <span className="layout-stock-legend-stocked">{t.stock.legendStocked}</span>
                      <span className="layout-stock-legend-empty">{t.stock.legendEmpty}</span>
                      <InfoTip text={t.stock.legendNote} />
                    </p>
                  )
                )}
                {shownStock?.truncated === true && (
                  <p className="field-note">{t.stock.truncated}</p>
                )}

                {selectedLocation === null ? (
                  shownStock !== null && <p className="field-note">{t.stock.pickHint}</p>
                ) : (
                  <>
                    <h3 className="layout-selection-title">
                      {t.stock.title(nameOf(selectedLocation))}
                      {!placedIds.has(selectedLocation) && (
                        <Chip size="sm">
                          {highlighted === null
                            ? t.locations.notOnDrawing
                            : t.locations.insideOnDrawing(nameOf(highlighted))}
                        </Chip>
                      )}
                    </h3>
                    {selectedStockRows !== null &&
                      (selectedStockRows.length === 0 ? (
                        <EmptyState size="sm" title={t.stock.empty} />
                      ) : (
                        <StockTable
                          label={t.stock.title(nameOf(selectedLocation))}
                          rows={selectedStockRows}
                          uomLookup={uomLookup}
                          qualityStatusName={qualityStatusName}
                        />
                      ))}
                  </>
                )}
              </>
            ),
        }}
      />

      {editing && warehouseId !== null && (
        <LayoutEditorDialog
          warehouseId={warehouseId}
          warehouseLabel={warehouseLabel}
          initialIncludeInactive={includeInactive}
          initialExpandedIds={expandedIds}
          onClose={() => {
            setEditing(false);
          }}
          onSaved={() => {
            setEditing(false);
            setFlash(t.map.saved);
            void stock.refetch();
          }}
        />
      )}
    </>
  );
};
