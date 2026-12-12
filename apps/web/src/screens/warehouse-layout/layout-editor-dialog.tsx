import {
  AlertBanner,
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  Progress,
  Skeleton,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { MarkerOverlay, type OverlayMarker } from '@omf-mes/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { locationMarkerLabel } from '../../patterns/location-label';
import { initialExpandedLocationIds } from '../../patterns/location-tree';
import { SaveErrorBanner } from '../../patterns/master';
import {
  checkDrawingFile,
  DRAWING_MIME_TYPES,
  hasMarker,
  isDirty,
  placeMarker,
  removeMarker,
  shapeMarker,
  toReplaceBody,
  type LayoutDraft,
} from './layout-draft';
import { useCanWriteLocations } from '../warehouse-location/queries';
import { AliasPopover } from './alias-popover';
import { LoadErrorBanner } from './load-error-banner';
import { LocationList } from './location-list';
import { EditorToolbar } from './editor-toolbar';
import { MarkerPropsPanel } from './marker-props-panel';
import { isPlaceable, splitPlaceable, useKnownLocations } from './placeable';
import { useDrawingContent, useLayout, useLayoutReplace, useLocations } from './queries';
import type { LocationView } from './types';
import { useDrawingReplace } from './use-drawing-replace';
import { useObjectUrl } from './use-object-url';

const t = messages.warehouseLayout;
const wl = messages.warehouseLocation;

const EMPTY_MARKERS: LayoutDraft = [];
const EMPTY_LOCATIONS: LocationView[] = [];

const DRAWING_ACCEPT = DRAWING_MIME_TYPES.join(',');

export interface LayoutEditorDialogProps {
  warehouseId: number;
  warehouseLabel: string;
  initialIncludeInactive?: boolean;
  initialExpandedIds?: ReadonlySet<number>;
  onClose: () => void;
  onSaved: () => void;
}

export const LayoutEditorDialog = ({
  warehouseId,
  warehouseLabel,
  initialIncludeInactive = false,
  initialExpandedIds,
  onClose,
  onSaved,
}: LayoutEditorDialogProps) => {
  const [includeInactive, setIncludeInactive] = useState(initialIncludeInactive);
  const [selectedLocation, setSelectedLocation] = useState<number | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [autoNext, setAutoNext] = useState(true);

  const fileInput = useRef<HTMLInputElement>(null);

  const canEditAlias = useCanWriteLocations();
  const [aliasTarget, setAliasTarget] = useState<LocationView | null>(null);
  const queryClient = useQueryClient();
  const applySavedAlias = (saved: LocationView): void => {
    const scope = ['warehouse-layout', 'locations', warehouseId] as const;
    queryClient.setQueriesData<LocationView[]>({ queryKey: scope }, (list) =>
      list?.map((row) =>
        row.locationId === saved.locationId
          ? { ...row, aliasName: saved.aliasName, locationName: saved.locationName }
          : row,
      ),
    );
    void queryClient.invalidateQueries({ queryKey: scope });
  };

  const layout = useLayout(warehouseId, false);
  const locations = useLocations(warehouseId, includeInactive);
  const serverMarkers = layout.data?.markers ?? EMPTY_MARKERS;
  const rows = locations.data ?? EMPTY_LOCATIONS;
  const knownLocations = useKnownLocations(warehouseId, rows);
  const placeable = useMemo(
    () => splitPlaceable(serverMarkers, knownLocations),
    [serverMarkers, knownLocations],
  );
  const original = placeable.kept;
  const placeableRows = useMemo(() => rows.filter(isPlaceable), [rows]);

  const [boardMounted, setBoardMounted] = useState(false);
  const [labelsFitted, setLabelsFitted] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setBoardMounted(true);
    });

    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);

  const [base, setBase] = useState<LayoutDraft>(original);
  const [draft, setDraft] = useState<LayoutDraft>(original);
  const [seenOriginal, setSeenOriginal] = useState<LayoutDraft>(original);
  const draftDirty = isDirty(draft, base);

  const resync = (markers: LayoutDraft): void => {
    setBase(markers);
    setDraft(markers);
    setSeenOriginal(markers);
    setSelectedLocation(null);
    setHint(null);
  };

  if (seenOriginal !== original) {
    if (draftDirty) {
      setSeenOriginal(original);
    } else {
      resync(original);
    }
  }

  const [expandedIds, setExpandedIds] = useState<ReadonlySet<number> | null>(
    initialExpandedIds ?? null,
  );

  if (expandedIds === null && locations.data !== undefined) {
    setExpandedIds(initialExpandedLocationIds(locations.data));
  }

  const drawingAttachmentId = layout.data?.drawingAttachmentId ?? null;
  const drawingContent = useDrawingContent(drawingAttachmentId);
  const drawingSrc = useObjectUrl(drawingContent.data);
  const drawingAspect = useImageAspect(drawingSrc);

  const replace = useLayoutReplace(warehouseId, () => {
    setBase(draft);
    void layout.refetch();
    onSaved();
  });

  const drawing = useDrawingReplace({
    warehouseId,
    currentDrawingAttachmentId: drawingAttachmentId,
    refetchLayout: layout.refetch,
    onReplaced: () => {
      setFlash(t.map.drawingReplaced);
    },
  });

  const busy = replace.isSaving || drawing.isBusy;
  const busyLabel = drawing.phase === 'uploading' ? t.map.uploadingLabel : t.map.savingDrawingLabel;

  const drawingOverwrites =
    drawing.error?.kind === 'conflict' && drawing.pendingAttachmentId !== null;

  const reloadLatest = (): void => {
    void layout.refetch().then((result) => {
      if (result.isSuccess) resync(result.data.markers);
    });
  };

  const requestClose = (): void => {
    if (busy) return;
    if (draftDirty) {
      setConfirmingDiscard(true);
      return;
    }
    onClose();
  };

  const markerNames = (locationId: number): { label: string; ariaLabel?: string } => {
    const found = rows.find((row) => row.locationId === locationId);
    if (found === undefined) return { label: t.locations.unknown(locationId) };
    const label = locationMarkerLabel(found);

    return label === found.locationCode
      ? { label }
      : { label, ariaLabel: `${found.locationCode} ${label}` };
  };

  const overlayMarkers: OverlayMarker[] = draft.map((marker) => ({
    id: String(marker.locationId),
    x: marker.x,
    y: marker.y,
    ...markerNames(marker.locationId),
    selected: marker.locationId === selectedLocation,
    width: marker.width,
    height: marker.height,
    rotation: marker.rotation,
  }));

  const selectedMarker =
    selectedLocation === null
      ? undefined
      : draft.find((marker) => marker.locationId === selectedLocation);

  const place = (x: number, y: number): void => {
    if (selectedLocation === null) {
      setHint(t.map.placeNeedsLocation);
      return;
    }

    setHint(null);
    const next = placeMarker(draft, selectedLocation, x, y);
    setDraft(next);
    if (autoNext && !hasMarker(draft, selectedLocation)) pickNextUnplaced(next, selectedLocation);
  };

  const pickNextUnplaced = (markers: LayoutDraft, after: number): void => {
    const index = placeableRows.findIndex((row) => row.locationId === after);
    const ordered = [...placeableRows.slice(index + 1), ...placeableRows.slice(0, index + 1)];
    const nextRow = ordered.find((row) => !hasMarker(markers, row.locationId));
    if (nextRow === undefined) return;
    setSelectedLocation(nextRow.locationId);
    const parentId = nextRow.parentLocationId;
    if (
      parentId !== null &&
      parentId !== undefined &&
      expandedIds !== null &&
      !expandedIds.has(parentId)
    ) {
      setExpandedIds(new Set([...expandedIds, parentId]));
    }
  };

  const placedCount = placeableRows.filter((row) => hasMarker(draft, row.locationId)).length;

  const removeSelected = (): void => {
    if (selectedLocation === null) {
      setHint(t.map.removeNeedsMarker);
      return;
    }
    setDraft(removeMarker(draft, selectedLocation));
  };

  const pickFile = (file: File | null, input: HTMLInputElement): void => {
    input.value = '';

    if (file === null) return;

    setFileNote(null);
    drawing.clearFileError();

    const verdict = checkDrawingFile(file);

    if (verdict === 'type') {
      setFileNote(t.map.fileTypeRejected);
      return;
    }

    if (verdict === 'size') {
      setFileNote(t.map.fileTooLarge);
      return;
    }

    if (drawingAttachmentId === null) {
      drawing.start(file);
      return;
    }

    setPendingFile(file);
  };

  const pickLocation = (locationId: number): void => {
    setSelectedLocation(locationId);
    setHint(null);
  };

  const canSave = !layout.isPending && !layout.isError && !replace.isSaving;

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

  const footer = (
    <>
      <span className="layout-editor-footer-gap">
        {replace.isSaving && <span className="field-note">{t.map.saving}</span>}
      </span>
      <Button variant="outlined" disabled={busy} onClick={requestClose}>
        {t.editor.cancel}
      </Button>
      <Button
        // ui-check-ignore: C-4 옛 화면 그대로 옮긴 단추 — 바꾼 표식이 없거나 배치도를 못 받았을 때(판 위 안내 줄) 잠긴다
        disabled={!canSave || drawing.isBusy || !draftDirty}
        onClick={() => {
          replace.write(
            toReplaceBody(splitPlaceable(draft, knownLocations).kept, drawingAttachmentId),
          );
        }}
      >
        {t.map.save}
      </Button>
    </>
  );

  return (
    <>
      <Dialog
        open
        size="lg"
        className="dialog-icon-edit layout-editor-dialog"
        title={t.editor.title}
        closeOnBackdropClick={false}
        showCloseButton={!busy}
        onClose={requestClose}
        footer={footer}
      >
        <dl className="bulk-create-target layout-editor-target">
          <div>
            <dt>{wl.fields.warehouse}</dt>
            <dd>{warehouseLabel}</dd>
          </div>
        </dl>
        <div className="layout-editor-body">
          <section className="layout-editor-list" aria-label={t.panes.locations}>
            <Checkbox
              checked={includeInactive}
              disabled={drawing.isBusy}
              onChange={(event) => {
                setIncludeInactive(event.target.checked);
              }}
            >
              {t.locations.includeInactive}
            </Checkbox>
            {placeableRows.length > 0 && (
              <div className="layout-editor-progress">
                <span>{t.editor.progress(placedCount, placeableRows.length)}</span>
                <span className="layout-editor-progress-bar" aria-hidden="true">
                  <span
                    style={{
                      inlineSize: `${String(Math.round((placedCount / placeableRows.length) * 100))}%`,
                    }}
                  />
                </span>
              </div>
            )}
            {locations.isError ? (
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
                locations={placeableRows}
                isPlaced={(locationId) => hasMarker(draft, locationId)}
                selectedLocationId={selectedLocation}
                onPick={pickLocation}
                expandedIds={expandedIds ?? new Set()}
                onExpandedChange={setExpandedIds}
                compact
                {...(canEditAlias ? { onEditAlias: setAliasTarget } : {})}
                empty={
                  rows.length === 0 ? undefined : (
                    <EmptyState size="sm" live title={t.editor.emptyPlaceable} />
                  )
                }
              />
            )}
            {aliasTarget !== null && (
              <AliasPopover
                key={aliasTarget.locationId}
                location={aliasTarget}
                onClose={() => {
                  setAliasTarget(null);
                }}
                onSaved={applySavedAlias}
              />
            )}
          </section>

          <section className="layout-editor-map" aria-label={t.panes.map}>
            <input
              ref={fileInput}
              type="file"
              accept={DRAWING_ACCEPT}
              className="file-input"
              aria-label={t.map.upload}
              disabled={draftDirty || busy}
              onChange={(event) => {
                pickFile(event.target.files?.[0] ?? null, event.target);
              }}
            />
            <EditorToolbar
              uploadLabel={drawing.isBusy ? busyLabel : t.map.upload}
              uploadLoading={drawing.isBusy}
              uploadDisabled={draftDirty || replace.isSaving}
              onUpload={() => {
                fileInput.current?.click();
              }}
              resetDisabled={busy || !draftDirty}
              onReset={() => {
                setDraft(base);
                setHint(null);
              }}
              autoNext={autoNext}
              onAutoNextChange={setAutoNext}
              zoom={zoom}
              onZoomChange={setZoom}
            />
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
            {placeable.dropped > 0 && (
              <div className="banner-slot">
                <AlertBanner variant="info">
                  {t.editor.legacyMarkers(placeable.dropped)}
                </AlertBanner>
              </div>
            )}
            <SaveErrorBanner error={replace.error} onReload={reloadLatest} />

            {drawing.errorStep === 'save' && (
              <>
                <SaveErrorBanner error={drawing.error} onReload={reloadLatest} />
                {drawing.pendingAttachmentId !== null && (
                  <div className="form-actions">
                    <Button
                      variant="outlined"
                      size="sm"
                      disabled={drawing.isBusy}
                      onClick={() => {
                        drawing.retrySave();
                      }}
                    >
                      {drawingOverwrites ? t.map.overwriteDrawing : t.map.retrySaveDrawing}
                    </Button>
                  </div>
                )}
              </>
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
              <>
                <div className="layout-editor-stage">
                  <div
                    className={
                      drawingAspect === null
                        ? 'drawing-stage layout-editor-board is-blank'
                        : 'drawing-stage layout-editor-board'
                    }
                    style={
                      {
                        '--board-zoom': String(zoom),
                        ...(drawingAspect === null
                          ? {}
                          : { '--drawing-aspect': String(drawingAspect) }),
                      } as CSSProperties
                    }
                  >
                    {boardMounted && (
                      <MarkerOverlay
                        src={drawingSrc}
                        imageLabel={t.map.imageLabel}
                        markers={overlayMarkers}
                        placeholder={drawingPlaceholder}
                        readOnly={busy}
                        onLabelsFitted={() => {
                          setLabelsFitted(true);
                        }}
                        onPlace={place}
                        onSelect={(id) => {
                          pickLocation(Number(id));
                        }}
                        onMove={(id, x, y) => {
                          setDraft(placeMarker(draft, Number(id), x, y));
                        }}
                        onShape={(id, shape) => {
                          setDraft(shapeMarker(draft, Number(id), shape));
                        }}
                        describePosition={t.map.markerPosition}
                        describeMove={t.map.markerMoved}
                        describeReadOnly={t.map.boardLocked}
                      />
                    )}

                    {!(boardMounted && labelsFitted) && (
                      <div className="layout-editor-drawing" role="status">
                        <div className="drawing-busy-note">
                          <Progress indeterminate size="sm" aria-hidden />
                          <span>{t.editor.drawingBoard}</span>
                        </div>
                      </div>
                    )}

                    {drawing.isBusy && (
                      <div className="drawing-busy" role="status">
                        <div className="drawing-busy-note">
                          <Progress indeterminate size="sm" aria-hidden />
                          <span>{busyLabel}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {hint !== null && <p className="field-error">{hint}</p>}

                {fileNote !== null && <p className="field-error">{fileNote}</p>}
                {drawing.fileError !== null && <p className="field-error">{drawing.fileError}</p>}
                {drawing.errorStep === 'upload' && <SaveErrorBanner error={drawing.error} />}
              </>
            )}
          </section>

          <MarkerPropsPanel
            location={
              selectedLocation === null
                ? undefined
                : rows.find((row) => row.locationId === selectedLocation)
            }
            marker={selectedMarker}
            disabled={busy}
            onShapeChange={(shape) => {
              if (selectedMarker !== undefined) {
                setDraft(shapeMarker(draft, selectedMarker.locationId, shape));
              }
            }}
            onRemove={removeSelected}
          />
        </div>
      </Dialog>

      {pendingFile !== null && (
        <Dialog
          className="dialog-icon-upload"
          open
          size="sm"
          title={t.map.replaceDrawingTitle}
          onClose={() => {
            setPendingFile(null);
          }}
          footer={
            <>
              <Button
                variant="outlined"
                onClick={() => {
                  setPendingFile(null);
                }}
              >
                {t.map.cancel}
              </Button>
              <Button
                onClick={() => {
                  setPendingFile(null);
                  drawing.start(pendingFile);
                }}
              >
                {t.map.confirm}
              </Button>
            </>
          }
        >
          <p className="dialog-lead">{pendingFile.name}</p>
        </Dialog>
      )}

      {confirmingDiscard && (
        <Dialog
          className="dialog-icon-undo"
          open
          size="sm"
          showCloseButton={false}
          title={messages.common.unsavedLeave.title}
          onClose={() => {
            setConfirmingDiscard(false);
          }}
          footer={
            <>
              <Button
                variant="outlined"
                onClick={() => {
                  setConfirmingDiscard(false);
                }}
              >
                {messages.common.unsavedLeave.keep}
              </Button>
              <Button
                onClick={() => {
                  setConfirmingDiscard(false);
                  onClose();
                }}
              >
                {messages.common.unsavedLeave.confirm}
              </Button>
            </>
          }
        >
          <p>{messages.common.unsavedLeave.body}</p>
        </Dialog>
      )}
    </>
  );
};

const useImageAspect = (src: string | undefined): number | null => {
  const [aspect, setAspect] = useState<number | null>(null);

  useEffect(() => {
    if (src === undefined || typeof Image === 'undefined') {
      setAspect(null);
      return undefined;
    }

    const image = new Image();
    let alive = true;

    image.onload = () => {
      if (alive && image.naturalWidth > 0 && image.naturalHeight > 0)
        setAspect(image.naturalWidth / image.naturalHeight);
    };
    image.src = src;

    return () => {
      alive = false;
    };
  }, [src]);

  return aspect;
};
