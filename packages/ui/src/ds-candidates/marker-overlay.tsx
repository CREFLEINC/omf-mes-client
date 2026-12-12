import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';

import './marker-overlay.css';

export interface OverlayMarker {
  id: string;
  x: number;
  y: number;
  label: string;
  ariaLabel?: string;
  selected?: boolean;
  width?: number;
  height?: number;
  rotation?: number;
  tone?: 'default' | 'muted';
}

export interface OverlayMarkerShape {
  width: number;
  height: number;
  rotation: number;
}

export interface MarkerOverlayProps {
  src?: string;
  imageLabel: string;
  markers: OverlayMarker[];
  placeholder?: ReactNode;
  readOnly?: boolean;
  step?: number;
  onPlace?: (x: number, y: number) => void;
  onSelect?: (id: string) => void;
  onMove?: (id: string, x: number, y: number) => void;
  onShape?: (id: string, shape: OverlayMarkerShape) => void;
  describePosition?: (xPercent: number, yPercent: number) => string;
  describeMove?: (label: string, xPercent: number, yPercent: number) => string;
  describeReadOnly?: string;
  onLabelsFitted?: () => void;
}

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

const MIN_SHAPE_SIZE = 0.01;

const ROTATION_SNAP_DEG = 15;

const CORNERS = ['nw', 'ne', 'se', 'sw'] as const;

const LABEL_MAX_PX = 12;
const LABEL_MIN_PX = 8;
const LABEL_STEP_PX = 0.5;
const LABEL_CLASS = 'marker-overlay-pin-label';
const LABEL_OVERFLOW_CLASS = 'marker-overlay-pin-label-overflow';

const breakableLabel = (label: string): ReactNode =>
  label.split(/(?<=-)/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));

const LABEL_RECHECK_ROUNDS = 2;

const floorToStep = (px: number): number => Math.floor(px / LABEL_STEP_PX + 1e-9) * LABEL_STEP_PX;

interface LabelFit {
  box: HTMLElement;
  label: HTMLElement;
  room: number;
  size: number;
}

const overflowsBox = (fit: LabelFit): boolean =>
  fit.label.scrollWidth > fit.room || fit.label.offsetHeight > fit.box.clientHeight;

const setLabelSize = (fit: LabelFit, size: number): void => {
  fit.size = size;
  fit.label.style.fontSize = `${String(size)}px`;
};

const fitBoxLabels = (boxes: readonly HTMLElement[]): void => {
  const fits: LabelFit[] = [];

  for (const box of boxes) {
    const label = box.querySelector<HTMLElement>(`.${LABEL_CLASS}`);

    if (label === null) continue;
    label.style.fontSize = `${String(LABEL_MAX_PX)}px`;
    label.classList.remove(LABEL_OVERFLOW_CLASS);
    fits.push({ box, label, room: 0, size: LABEL_MAX_PX });
  }

  if (fits.length === 0) return;

  const ratios = fits.map((fit) => {
    const style = getComputedStyle(fit.box);
    const padding =
      (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);

    fit.room = fit.box.clientWidth - padding;

    const width = fit.label.scrollWidth;
    const height = fit.label.offsetHeight;
    const roomHeight = fit.box.clientHeight;

    if (width <= fit.room && height <= roomHeight) return 1;

    return Math.min(width > 0 ? fit.room / width : 1, height > 0 ? roomHeight / height : 1);
  });

  fits.forEach((fit, index) => {
    const ratio = ratios[index] ?? 1;

    if (ratio >= 1) return;
    setLabelSize(
      fit,
      Math.min(LABEL_MAX_PX, Math.max(LABEL_MIN_PX, floorToStep(LABEL_MAX_PX * ratio))),
    );
  });

  for (let round = 0; ; round += 1) {
    const over = fits.map(overflowsBox);
    const shrinkable = fits.filter((fit, index) => over[index] === true && fit.size > LABEL_MIN_PX);

    if (round >= LABEL_RECHECK_ROUNDS || shrinkable.length === 0) {
      fits.forEach((fit, index) => {
        if (over[index] === true) fit.label.classList.add(LABEL_OVERFLOW_CLASS);
      });
      return;
    }

    for (const fit of shrinkable) setLabelSize(fit, fit.size - LABEL_STEP_PX);
  }
};

interface ShapeDragState {
  id: string;
  pointerId: number;
  kind: 'resize' | 'rotate';
}

const isBox = (
  marker: OverlayMarker,
): marker is OverlayMarker & { width: number; height: number } =>
  marker.width !== undefined && marker.height !== undefined;

const round = (value: number): number => Math.round(value * 10000) / 10000;

const DRAG_THRESHOLD_PX = 3;

const DRAG_THRESHOLD_TOUCH_PX = 8;

const CLICK_SWALLOW_WINDOW_MS = 500;

const percent = (value: number): number => Math.round(value * 100);

const plainPosition = (x: number, y: number): string =>
  `${String(percent(x))}% / ${String(percent(y))}%`;

interface DragState {
  id: string;
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  moved: boolean;
  last: { x: number; y: number } | null;
}

export const MarkerOverlay = ({
  src,
  imageLabel,
  markers,
  placeholder,
  readOnly = false,
  step = 0.01,
  onPlace,
  onSelect,
  onMove,
  onShape,
  describePosition,
  describeMove,
  describeReadOnly,
  onLabelsFitted,
}: MarkerOverlayProps) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const shapeDragRef = useRef<ShapeDragState | null>(null);
  const swallowClickRef = useRef<number | null>(null);
  const domId = useId();
  const readOnlyNoteId = `${domId}locked`;
  const [notice, setNotice] = useState('');

  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const observedBoxesRef = useRef(new Map<Element, string>());
  const fittedOnceRef = useRef(false);
  const onLabelsFittedRef = useRef(onLabelsFitted);

  useLayoutEffect(() => {
    onLabelsFittedRef.current = onLabelsFitted;
  });

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined;

    const observer = new ResizeObserver((entries) => {
      fitBoxLabels(
        entries
          .map((entry) => entry.target)
          .filter((target): target is HTMLElement => target instanceof HTMLElement),
      );
    });
    const observed = observedBoxesRef.current;

    resizeObserverRef.current = observer;
    for (const box of observed.keys()) observer.observe(box);

    return () => {
      observer.disconnect();
      resizeObserverRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const board = boardRef.current;

    if (board === null) return;

    const observed = observedBoxesRef.current;
    const present = new Set<Element>();
    const changed: HTMLElement[] = [];
    let removed = false;

    for (const box of Array.from(board.querySelectorAll<HTMLElement>('.marker-overlay-box'))) {
      present.add(box);
      const signature = `${box.getAttribute('aria-label') ?? ''}|${box.style.width}|${box.style.height}`;

      if (observed.get(box) === signature) continue;
      if (!observed.has(box)) resizeObserverRef.current?.observe(box);
      observed.set(box, signature);
      changed.push(box);
    }

    fitBoxLabels(changed);

    for (const box of [...observed.keys()]) {
      if (present.has(box)) continue;
      resizeObserverRef.current?.unobserve(box);
      observed.delete(box);
      removed = true;
    }

    if (!fittedOnceRef.current || changed.length > 0 || removed) {
      fittedOnceRef.current = true;
      onLabelsFittedRef.current?.();
    }
  });

  useEffect(() => {
    const drag = dragRef.current;

    if (drag !== null && !markers.some((marker) => marker.id === drag.id)) dragRef.current = null;
  }, [markers]);

  const lockedNote = readOnly ? describeReadOnly : undefined;

  const positionText = (x: number, y: number): string =>
    describePosition?.(percent(x), percent(y)) ?? plainPosition(x, y);

  const moveText = (label: string, x: number, y: number): string =>
    describeMove?.(label, percent(x), percent(y)) ?? `${label}: ${plainPosition(x, y)}`;

  const toRatio = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const board = boardRef.current;

    if (board === null) return null;

    const rect = board.getBoundingClientRect();

    if (rect.width === 0 || rect.height === 0) return null;

    return {
      x: round(clamp((clientX - rect.left) / rect.width)),
      y: round(clamp((clientY - rect.top) / rect.height)),
    };
  };

  const swallowedClick = (): boolean => {
    const markedAt = swallowClickRef.current;

    swallowClickRef.current = null;

    if (markedAt === null) return false;

    return performance.now() - markedAt <= CLICK_SWALLOW_WINDOW_MS;
  };

  const handleBoardClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (swallowedClick()) return;
    if (readOnly || onPlace === undefined) return;

    const ratio = toRatio(event.clientX, event.clientY);

    if (ratio !== null) onPlace(ratio.x, ratio.y);
  };

  const handleMarkerClick = (marker: OverlayMarker): void => {
    if (swallowedClick()) return;

    onSelect?.(marker.id);
  };

  const handleMarkerKeyDown = (event: KeyboardEvent<HTMLButtonElement>, marker: OverlayMarker) => {
    swallowClickRef.current = null;

    if (readOnly || onMove === undefined) return;

    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = delta[event.key];

    if (move === undefined) return;

    event.preventDefault();

    const x = round(clamp(marker.x + move[0]));
    const y = round(clamp(marker.y + move[1]));

    onMove(marker.id, x, y);
    setNotice(moveText(marker.label, x, y));
  };

  const releaseCapture = (target: HTMLButtonElement, pointerId: number): void => {
    try {
      if (typeof target.releasePointerCapture === 'function')
        target.releasePointerCapture(pointerId);
    } catch {
    }
  };

  const handleMarkerPointerDown = (
    event: PointerEvent<HTMLButtonElement>,
    marker: OverlayMarker,
  ): void => {
    swallowClickRef.current = null;

    if (readOnly || onMove === undefined) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    const stale = dragRef.current;

    if (stale !== null) {
      if (stale.pointerId !== event.pointerId && event.pointerType !== 'mouse') return;

      dragRef.current = null;
    }

    dragRef.current = {
      id: marker.id,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      last: null,
    };

    const target = event.currentTarget;

    try {
      if (typeof target.setPointerCapture === 'function') target.setPointerCapture(event.pointerId);
    } catch {
    }
  };

  const handleMarkerPointerMove = (
    event: PointerEvent<HTMLButtonElement>,
    marker: OverlayMarker,
  ): void => {
    const drag = dragRef.current;

    if (drag === null || drag.id !== marker.id || drag.pointerId !== event.pointerId) return;

    if (readOnly) {
      releaseCapture(event.currentTarget, event.pointerId);
      dragRef.current = null;

      return;
    }

    if (event.pointerType === 'mouse' && event.buttons === 0) {
      releaseCapture(event.currentTarget, event.pointerId);
      dragRef.current = null;

      return;
    }

    if (!drag.moved) {
      const threshold = drag.pointerType === 'touch' ? DRAG_THRESHOLD_TOUCH_PX : DRAG_THRESHOLD_PX;

      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < threshold) return;

      drag.moved = true;
    }

    const ratio = toRatio(event.clientX, event.clientY);

    if (ratio === null) return;

    drag.last = ratio;
    onMove?.(marker.id, ratio.x, ratio.y);
  };

  const endDrag = (event: PointerEvent<HTMLButtonElement>): DragState | null => {
    const drag = dragRef.current;

    if (drag === null || drag.pointerId !== event.pointerId) return null;

    releaseCapture(event.currentTarget, event.pointerId);

    dragRef.current = null;

    return drag;
  };

  const handleMarkerPointerUp = (
    event: PointerEvent<HTMLButtonElement>,
    marker: OverlayMarker,
  ): void => {
    const drag = endDrag(event);

    if (drag === null || !drag.moved) return;

    swallowClickRef.current = performance.now();

    if (drag.last !== null) setNotice(moveText(marker.label, drag.last.x, drag.last.y));
  };

  const handleMarkerPointerCancel = (event: PointerEvent<HTMLButtonElement>): void => {
    const drag = endDrag(event);

    if (drag !== null && drag.moved) swallowClickRef.current = performance.now();
  };

  const handleMarkerLostPointerCapture = (event: PointerEvent<HTMLButtonElement>): void => {
    endDrag(event);
  };

  const handleShapePointerDown = (
    event: PointerEvent<HTMLSpanElement>,
    marker: OverlayMarker,
    kind: ShapeDragState['kind'],
  ): void => {
    event.stopPropagation();
    swallowClickRef.current = null;

    if (readOnly || onShape === undefined) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    event.preventDefault();
    shapeDragRef.current = { id: marker.id, pointerId: event.pointerId, kind };

    const target = event.currentTarget;

    try {
      if (typeof target.setPointerCapture === 'function') target.setPointerCapture(event.pointerId);
    } catch {
    }
  };

  const handleShapePointerMove = (
    event: PointerEvent<HTMLSpanElement>,
    marker: OverlayMarker,
  ): void => {
    const shapeDrag = shapeDragRef.current;

    if (shapeDrag === null || shapeDrag.id !== marker.id || shapeDrag.pointerId !== event.pointerId)
      return;

    event.stopPropagation();

    if (readOnly || !isBox(marker)) {
      shapeDragRef.current = null;
      return;
    }

    const board = boardRef.current;
    if (board === null) return;

    const rect = board.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dx = event.clientX - (rect.left + marker.x * rect.width);
    const dy = event.clientY - (rect.top + marker.y * rect.height);
    const rotation = marker.rotation ?? 0;

    if (shapeDrag.kind === 'resize') {
      const radians = (rotation * Math.PI) / 180;
      const localX = dx * Math.cos(radians) + dy * Math.sin(radians);
      const localY = -dx * Math.sin(radians) + dy * Math.cos(radians);
      const size = (value: number): number => round(Math.min(1, Math.max(MIN_SHAPE_SIZE, value)));

      onShape?.(marker.id, {
        width: size((2 * Math.abs(localX)) / rect.width),
        height: size((2 * Math.abs(localY)) / rect.height),
        rotation,
      });
      return;
    }

    const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const snapped = event.shiftKey
      ? Math.round(degrees / ROTATION_SNAP_DEG) * ROTATION_SNAP_DEG
      : Math.round(degrees);

    onShape?.(marker.id, {
      width: marker.width,
      height: marker.height,
      rotation: ((snapped % 360) + 360) % 360,
    });
  };

  const handleShapePointerEnd = (event: PointerEvent<HTMLSpanElement>): void => {
    const shapeDrag = shapeDragRef.current;

    if (shapeDrag === null || shapeDrag.pointerId !== event.pointerId) return;

    event.stopPropagation();
    shapeDragRef.current = null;
    swallowClickRef.current = performance.now();

    const target = event.currentTarget;

    try {
      if (typeof target.releasePointerCapture === 'function')
        target.releasePointerCapture(event.pointerId);
    } catch {
    }
  };

  const shapeHandles = (marker: OverlayMarker): ReactNode => {
    if (marker.selected !== true || readOnly || onShape === undefined || !isBox(marker))
      return null;

    const handlers = (kind: ShapeDragState['kind']) => ({
      'aria-hidden': true,
      'data-shape-handle': kind,
      onPointerDown: (event: PointerEvent<HTMLSpanElement>) => {
        handleShapePointerDown(event, marker, kind);
      },
      onPointerMove: (event: PointerEvent<HTMLSpanElement>) => {
        handleShapePointerMove(event, marker);
      },
      onPointerUp: handleShapePointerEnd,
      onPointerCancel: handleShapePointerEnd,
      onClick: (event: MouseEvent<HTMLSpanElement>) => {
        event.stopPropagation();
      },
    });

    return (
      <>
        {CORNERS.map((corner) => (
          <span
            key={corner}
            className={`marker-overlay-handle marker-overlay-handle-${corner}`}
            {...handlers('resize')}
          />
        ))}
        <span className="marker-overlay-rotate" {...handlers('rotate')} />
      </>
    );
  };

  return (
    <div className="marker-overlay">
      <div
        ref={boardRef}
        className="marker-overlay-board"
        role="group"
        aria-label={imageLabel}
        aria-describedby={lockedNote === undefined ? undefined : readOnlyNoteId}
        onPointerDownCapture={() => {
          swallowClickRef.current = null;
        }}
        onClick={handleBoardClick}
      >
        {src === undefined ? (
          <div className="marker-overlay-placeholder">{placeholder}</div>
        ) : (
          <img className="marker-overlay-image" src={src} alt={imageLabel} draggable={false} />
        )}

        {markers.map((marker, index) => {
          const positionId = `${domId}pos-${String(index)}`;

          return (
            <button
              key={marker.id}
              type="button"
              className={[
                'marker-overlay-pin',
                isBox(marker) ? 'marker-overlay-box' : '',
                marker.selected === true ? 'marker-overlay-pin-selected' : '',
                marker.tone === 'muted' && marker.selected !== true
                  ? 'marker-overlay-pin-muted'
                  : '',
              ]
                .filter((name) => name !== '')
                .join(' ')}
              style={{
                left: `${String(marker.x * 100)}%`,
                top: `${String(marker.y * 100)}%`,
                ...(isBox(marker)
                  ? {
                      width: `${String(marker.width * 100)}%`,
                      height: `${String(marker.height * 100)}%`,
                      transform: `translate(-50%, -50%) rotate(${String(marker.rotation ?? 0)}deg)`,
                    }
                  : {}),
              }}
              aria-label={marker.ariaLabel ?? marker.label}
              aria-pressed={marker.selected === true}
              aria-describedby={positionId}
              onClick={(event) => {
                event.stopPropagation();
                handleMarkerClick(marker);
              }}
              onPointerDown={(event) => {
                handleMarkerPointerDown(event, marker);
              }}
              onPointerMove={(event) => {
                handleMarkerPointerMove(event, marker);
              }}
              onPointerUp={(event) => {
                handleMarkerPointerUp(event, marker);
              }}
              onPointerCancel={handleMarkerPointerCancel}
              onLostPointerCapture={handleMarkerLostPointerCapture}
              onKeyDown={(event) => {
                handleMarkerKeyDown(event, marker);
              }}
            >
              <span className={LABEL_CLASS}>
                {isBox(marker) ? breakableLabel(marker.label) : marker.label}
              </span>
              {shapeHandles(marker)}
              <span className="marker-overlay-sr-only" id={positionId}>
                {positionText(marker.x, marker.y)}
              </span>
            </button>
          );
        })}
      </div>

      {lockedNote !== undefined && (
        <div className="marker-overlay-sr-only" id={readOnlyNoteId}>
          {lockedNote}
        </div>
      )}

      <div className="marker-overlay-sr-only" aria-live="polite">
        {notice}
      </div>
    </div>
  );
};
