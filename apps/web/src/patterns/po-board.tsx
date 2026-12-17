import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

import { isRowPicked, ROW_PICK_SELECTOR } from './row-pick';
import { Segmented } from './segmented';
import { SplitOrientationToggle, type SplitOrientation } from './split-orientation';

export const formatDotDate = (date: string): string => date.replaceAll('-', '.');

export const useFitToViewport = (remeasureKey?: string) => {
  const splitRef = useRef<HTMLDivElement>(null);
  const aboveRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const split = splitRef.current;
    if (split === null) return;

    const measure = (): void => {
      split.style.setProperty('--split-top', `${String(split.getBoundingClientRect().top)}px`);
    };
    measure();

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (aboveRef.current !== null) observer?.observe(aboveRef.current);
    const hubBar = split.closest('main')?.querySelector('.hub-bar');
    if (hubBar instanceof HTMLElement) observer?.observe(hubBar);
    window.addEventListener('resize', measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [remeasureKey]);

  return { splitRef, aboveRef };
};

export const OneLine = ({ text }: { text: string }) => {
  const [tip, setTip] = useState<{ left?: number; right?: number; top: number } | null>(null);

  return (
    <span
      className="po-board-one-line"
      data-cut-hint
      aria-label={text}
      onMouseEnter={(event) => {
        const el = event.currentTarget;
        if (el.scrollWidth <= el.clientWidth) return;
        const rect = el.getBoundingClientRect();
        setTip(
          rect.left > window.innerWidth / 2
            ? { right: window.innerWidth - rect.right, top: rect.bottom + 4 }
            : { left: rect.left, top: rect.bottom + 4 },
        );
      }}
      onMouseLeave={() => {
        setTip(null);
      }}
    >
      {text}
      {tip !== null && (
        <span className="po-board-tip" role="tooltip" style={tip}>
          {text}
        </span>
      )}
    </span>
  );
};

const SPLIT_MIN = 0.2;
const SPLIT_MAX = 0.75;
const SPLIT_STEP = 0.02;

const clampRatio = (value: number): number => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, value));

export const usePaneSplit = (storageKey: string, initial = 0.6) => {
  const ratioKey = `${storageKey}:ratio`;
  const [ratio, setRatio] = useState<number>(() => {
    try {
      window.localStorage.removeItem(storageKey);
      const saved = Number(window.localStorage.getItem(ratioKey));

      return saved > 0 ? clampRatio(saved) : initial;
    } catch {
      return initial;
    }
  });

  const commit = (next: number): void => {
    const value = clampRatio(next);
    setRatio(value);
    try {
      window.localStorage.setItem(ratioKey, String(value));
    } catch {}
  };

  const style = {
    '--split-left': `${String(ratio)}fr`,
    '--split-right': `${String(1 - ratio)}fr`,
    '--split-upper': `${String(ratio)}fr`,
    '--split-lower': `${String(1 - ratio)}fr`,
  } as CSSProperties;

  const collapseKey = `${storageKey}:collapsed`;
  const [collapsed, setCollapsed] = useState<boolean>(() => readFlag(collapseKey));
  const detailKey = `${storageKey}:detail-collapsed`;
  const [detailCollapsed, setDetailCollapsed] = useState<boolean>(
    () => !readFlag(collapseKey) && readFlag(detailKey),
  );
  const toggleCollapsed = (): void => {
    const next = !collapsed;
    setCollapsed(next);
    writeFlag(collapseKey, next);
    if (next && detailCollapsed) {
      setDetailCollapsed(false);
      writeFlag(detailKey, false);
    }
  };
  const toggleDetailCollapsed = (): void => {
    const next = !detailCollapsed;
    setDetailCollapsed(next);
    writeFlag(detailKey, next);
    if (next && collapsed) {
      setCollapsed(false);
      writeFlag(collapseKey, false);
    }
  };

  const reset = (): void => commit(initial);

  return {
    ratio,
    commit,
    reset,
    style,
    collapsed,
    toggleCollapsed,
    detailCollapsed,
    toggleDetailCollapsed,
    detail: { collapsed: detailCollapsed, onToggle: toggleDetailCollapsed },
  };
};

const readFlag = (key: string): boolean => {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};

const writeFlag = (key: string, value: boolean): void => {
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {}
};

export interface PaneCollapse {
  collapsed: boolean;
  onToggle: () => void;
  collapseLabel: string;
  expandLabel: string;
  count?: number;
  detail?: { collapsed: boolean; onToggle: () => void };
  layout?: { orientation: SplitOrientation; onChange: (next: SplitOrientation) => void };
}

const paneText = messages.common.paneList;

export const PaneListTools = ({ collapse }: { collapse: PaneCollapse }) => {
  const stacked = collapse.layout?.orientation === 'column';
  const detail = collapse.detail;
  const target = useFilterRowSlot();

  const tools = (
    <div className="po-board-list-tools">
      {collapse.layout !== undefined && (
        <SplitOrientationToggle
          orientation={collapse.layout.orientation}
          onChange={collapse.layout.onChange}
          inline
          target={null}
          iconOnly
        />
      )}
      <div className="po-board-list-fold split-orientation-switch">
        <div className="segmented is-icon-only" role="group" aria-label={paneText.foldGroup}>
          <button
            type="button"
            className={`segmented-option po-board-list-collapse${collapse.collapsed ? ' is-selected' : ''}`}
            aria-label={collapse.collapseLabel}
            aria-pressed={collapse.collapsed}
            title={collapse.collapseLabel}
            onClick={collapse.onToggle}
          >
            <Icon name={stacked ? 'top_panel_close' : 'left_panel_close'} size={18} />
          </button>
          {detail !== undefined && (
            <button
              type="button"
              className={`segmented-option po-board-detail-collapse${detail.collapsed ? ' is-selected' : ''}`}
              aria-label={paneText.detailCollapse}
              aria-pressed={detail.collapsed}
              title={paneText.detailCollapse}
              onClick={detail.onToggle}
            >
              <Icon name={stacked ? 'bottom_panel_close' : 'right_panel_close'} size={18} />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (target.slot !== null)
    return (
      <>
        {target.marker}
        {createPortal(tools, target.slot)}
      </>
    );
  return (
    <>
      {target.marker}
      {tools}
    </>
  );
};

const FOLDABLE_SPLIT = '.po-board-split, .list-collapsible, .erp-wo-adjustable-grid.is-side';
const FILTER_ROW =
  '.filter-bar, .warehouse-location-filter-row, .iqc-inspection-search, .pqc-web-search, .oqc-inspection-search, .view-tools-row';
const DETAIL_PANE = '.list-detail-detail, .board-frame-split > .po-board-pane:last-child';
const SLOT_BOUNDARY = '[role="dialog"], main, body';

const fitFilterRowSlot = (box: HTMLElement | null): void => {
  const row = box?.parentElement;
  if (box === null || row === null || row === undefined) return;
  if (window.getComputedStyle(row).display !== 'grid') {
    delete box.dataset.fit;
    return;
  }
  const rowRect = row.getBoundingClientRect();
  const items = [...row.children]
    .filter((child) => child !== box)
    .map((child) => child.getBoundingClientRect())
    .filter((rect) => rect.width > 0);
  if (items.length === 0) return;
  const firstTop = Math.min(...items.map((rect) => rect.top));
  const firstBottom = Math.min(
    ...items.filter((rect) => rect.top < firstTop + 1).map((rect) => rect.bottom),
  );
  const firstRow = items.filter((rect) => rect.top < firstBottom - 1);
  const used = Math.max(...firstRow.map((rect) => rect.right));
  const bottom = Math.max(...firstRow.map((rect) => rect.bottom));
  if (rowRect.right - used >= box.offsetWidth + 12) {
    box.dataset.fit = 'true';
    box.style.top = `${String(Math.round(bottom - rowRect.top - box.offsetHeight))}px`;
  } else {
    delete box.dataset.fit;
    box.style.removeProperty('top');
  }
};

const useFilterRowSlot = (): { marker: ReactNode; slot: HTMLElement | null } => {
  const markerRef = useRef<HTMLSpanElement>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  const place = (): void => {
    const marker = markerRef.current;
    if (marker === null || !marker.isConnected) return;
    const box = boxRef.current;
    const shown = (candidate: HTMLElement): boolean => {
      for (let el: HTMLElement | null = candidate; el !== null; el = el.parentElement) {
        if (el.hidden || window.getComputedStyle(el).display === 'none') return false;
      }
      return true;
    };
    const usable = (candidate: HTMLElement): boolean =>
      candidate.closest(DETAIL_PANE) === null &&
      shown(candidate) &&
      [...candidate.children].every(
        (child) => !child.classList.contains('filter-view-tools') || child === box,
      );
    let node: HTMLElement | null = marker.parentElement;
    let row: HTMLElement | null = null;
    while (node !== null) {
      row = [...node.querySelectorAll<HTMLElement>(FILTER_ROW)].find(usable) ?? null;
      if (row !== null || node.matches(SLOT_BOUNDARY)) break;
      node = node.parentElement;
    }

    if (box !== null && row !== null && box.parentElement === row) return;
    box?.remove();
    boxRef.current = null;
    if (row === null) {
      setSlot(null);
      return;
    }
    const next = document.createElement('div');
    next.className = 'filter-view-tools';
    if (marker.closest(FOLDABLE_SPLIT) !== null) next.dataset.fold = 'true';
    row.appendChild(next);
    boxRef.current = next;
    setSlot(next);
  };

  useLayoutEffect(() => {
    place();
    fitFilterRowSlot(boxRef.current);
  });

  useLayoutEffect(() => {
    const scope = markerRef.current?.closest(SLOT_BOUNDARY) ?? document.body;
    let frame = 0;
    const observer = new MutationObserver(() => {
      if (frame !== 0) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const box = boxRef.current;
        if (box === null || !box.isConnected) place();
        fitFilterRowSlot(boxRef.current);
      });
    });
    observer.observe(scope, { childList: true, subtree: true });
    const resize =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            fitFilterRowSlot(boxRef.current);
          });
    resize?.observe(scope);
    return () => {
      observer.disconnect();
      resize?.disconnect();
      if (frame !== 0) window.cancelAnimationFrame(frame);
      boxRef.current?.remove();
      boxRef.current = null;
    };
  }, []);

  return { marker: <span ref={markerRef} className="po-board-list-tools-marker" hidden />, slot };
};

export const PaneListHead = ({
  title,
  collapse,
  titleId,
  className,
  children,
  action,
}: {
  title: string;
  collapse: PaneCollapse;
  titleId?: string;
  className?: string;
  children?: ReactNode;
  action?: ReactNode;
}) => (
  <div
    className={className === undefined ? 'po-board-list-head' : `po-board-list-head ${className}`}
    data-detail-collapsed={collapse.detail?.collapsed === true ? 'true' : undefined}
  >
    {title !== '' && (
      <h2 className="pane-title" id={titleId}>
        {title}
      </h2>
    )}
    {collapse.count !== undefined && (
      <span className="po-board-list-count">{paneText.count(collapse.count)}</span>
    )}
    {children}
    <PaneListTools collapse={collapse} />
    {action !== undefined && <div className="po-board-list-action">{action}</div>}
  </div>
);

export const ListAddButton = ({
  label,
  onClick,
  disabled,
  className,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) => (
  <Button
    size="sm"
    className={className}
    leadingIcon={<Icon name="add" size={18} aria-hidden />}
    disabled={disabled}
    onClick={onClick}
  >
    {label}
  </Button>
);

const foldedListOf = (anchor: Element | null): Element | null => {
  const box = anchor?.closest('.po-board-gutter')?.parentElement;
  if (box == null) return null;
  const panes = [...box.children];

  return (
    panes.find((pane) =>
      [...pane.children].some((child) => child.classList.contains('po-board-list-head')),
    ) ??
    panes[0] ??
    null
  );
};

const rowPickersOf = (list: Element): HTMLElement[] => {
  const all = [...list.querySelectorAll<HTMLElement>(ROW_PICK_SELECTOR)].filter(
    (picker) => !(picker instanceof HTMLButtonElement && picker.disabled),
  );
  const table = (all.find(isRowPicked) ?? all[0])?.closest('table') ?? null;
  const rows = new Set<Element>();

  return all.filter((picker) => {
    if (table !== null && picker.closest('table') !== table) return false;
    const row = picker.closest('tr') ?? picker;
    if (rows.has(row)) return false;
    rows.add(row);
    return true;
  });
};

const useListStep = (anchor: RefObject<HTMLElement | null>) => {
  const [place, setPlace] = useState({ index: -1, count: 0 });

  useEffect(() => {
    const box = anchor.current?.closest('.po-board-gutter')?.parentElement;
    if (box == null) return undefined;
    const read = (): void => {
      const list = foldedListOf(anchor.current);
      const pickers = list === null ? [] : rowPickersOf(list);
      const index = pickers.findIndex(isRowPicked);
      setPlace((prev) =>
        prev.index === index && prev.count === pickers.length
          ? prev
          : { index, count: pickers.length },
      );
    };
    read();
    const watcher = new MutationObserver(read);
    watcher.observe(box, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-current', 'aria-pressed', 'aria-selected', 'disabled'],
    });

    return () => watcher.disconnect();
  }, [anchor]);

  const step = (delta: 1 | -1): void => {
    const list = foldedListOf(anchor.current);
    if (list === null) return;
    const pickers = rowPickersOf(list);
    const index = pickers.findIndex(isRowPicked);
    pickers[index < 0 ? 0 : index + delta]?.click();
  };

  return { ...place, step };
};

const ListStep = ({ anchor }: { anchor: RefObject<HTMLElement | null> }) => {
  const { index, count, step } = useListStep(anchor);
  if (count === 0) return null;

  return (
    <div className="po-board-list-step" role="group" aria-label={paneText.stepGroup}>
      <button
        type="button"
        aria-label={paneText.stepPrev}
        title={paneText.stepPrev}
        disabled={index <= 0}
        onClick={() => step(-1)}
      >
        <Icon name="keyboard_arrow_up" size={18} aria-hidden />
      </button>
      <span className="po-board-list-step-place" title={paneText.stepPosition(index + 1, count)}>
        <b>{index < 0 ? '—' : index + 1}</b>
        <span className="po-board-list-step-slash" aria-hidden>
          /
        </span>
        <span>{count}</span>
      </span>
      <button
        type="button"
        aria-label={paneText.stepNext}
        title={paneText.stepNext}
        disabled={index >= count - 1}
        onClick={() => step(1)}
      >
        <Icon name="keyboard_arrow_down" size={18} aria-hidden />
      </button>
    </div>
  );
};

const FoldedListTab = ({ collapse }: { collapse: PaneCollapse }) => {
  const tabRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={tabRef}
        type="button"
        className="po-board-list-tab"
        aria-label={collapse.expandLabel}
        aria-expanded={false}
        title={
          collapse.count === undefined
            ? collapse.expandLabel
            : `${collapse.expandLabel} (${paneText.count(collapse.count)})`
        }
        onClick={collapse.onToggle}
      >
        <span className="po-board-list-tab-body">
          <Icon
            name={collapse.layout?.orientation === 'column' ? 'top_panel_open' : 'left_panel_open'}
            size={16}
          />
          <b>{paneText.tab}</b>
          {collapse.count !== undefined && (
            <span className="po-board-list-count">{paneText.count(collapse.count)}</span>
          )}
        </span>
      </button>
      <ListStep anchor={tabRef} />
    </>
  );
};

export const ListCollapseTab = ({ collapse }: { collapse: PaneCollapse }) =>
  collapse.collapsed ? <FoldedListTab collapse={collapse} /> : null;

export const PaneSplitter = ({
  label,
  ratio,
  onChange,
  onReset,
  orientation = 'vertical',
  collapse,
}: {
  label: string;
  ratio: number;
  onChange: (ratio: number) => void;
  onReset?: () => void;
  orientation?: 'vertical' | 'horizontal';
  collapse?: PaneCollapse;
}) => (
  <div
    className="po-board-gutter"
    data-collapsed={collapse?.collapsed === true ? 'true' : undefined}
  >
    {collapse !== undefined && (
      <button
        type="button"
        className="po-board-collapse"
        aria-label={collapse.collapsed ? collapse.expandLabel : collapse.collapseLabel}
        aria-expanded={!collapse.collapsed}
        title={collapse.collapsed ? collapse.expandLabel : collapse.collapseLabel}
        onClick={collapse.onToggle}
      >
        <Icon name={collapse.collapsed ? 'left_panel_open' : 'left_panel_close'} size={18} />
      </button>
    )}
    {collapse !== undefined && <ListCollapseTab collapse={collapse} />}
    {collapse?.collapsed !== true && (
      <div
        className="po-board-splitter"
        role="separator"
        aria-orientation={orientation}
        aria-label={label}
        title={label}
        aria-valuemin={Math.round(SPLIT_MIN * 100)}
        aria-valuemax={Math.round(SPLIT_MAX * 100)}
        aria-valuenow={Math.round(ratio * 100)}
        tabIndex={0}
        onPointerDown={(event) => {
          const container = event.currentTarget.parentElement?.parentElement;
          if (container == null) return;
          event.preventDefault();
          const handle = event.currentTarget;
          const rect = container.getBoundingClientRect();
          const move = (moveEvent: PointerEvent): void => {
            onChange(
              orientation === 'horizontal'
                ? (moveEvent.clientY - rect.top) / rect.height
                : (moveEvent.clientX - rect.left) / rect.width,
            );
          };
          const up = (): void => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            document.body.classList.remove('po-board-resizing', 'is-row-resize');
            handle.classList.remove('is-dragging');
          };
          document.body.classList.add('po-board-resizing');
          handle.classList.add('is-dragging');
          if (orientation === 'horizontal') document.body.classList.add('is-row-resize');
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        }}
        onDoubleClick={onReset}
        onKeyDown={(event) => {
          const [less, more] =
            orientation === 'horizontal' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
          if (event.key === less) {
            event.preventDefault();
            onChange(ratio - SPLIT_STEP);
          }
          if (event.key === more) {
            event.preventDefault();
            onChange(ratio + SPLIT_STEP);
          }
        }}
      />
    )}
  </div>
);

export type PaneLayout = 'side' | 'stack';

export const usePaneLayout = (storageKey: string) => {
  const [layout, setLayout] = useState<PaneLayout>(() => {
    try {
      return window.localStorage.getItem(storageKey) === 'stack' ? 'stack' : 'side';
    } catch {
      return 'side';
    }
  });

  const change = (next: PaneLayout): void => {
    setLayout(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {}
  };

  const className = layout === 'stack' ? 'po-board-split is-stacked' : 'po-board-split is-side';

  return { layout, change, className };
};

export const PaneLayoutToggle = ({
  layout,
  onChange,
  labels,
}: {
  layout: PaneLayout;
  onChange: (next: PaneLayout) => void;
  labels: { group: string; side: string; stack: string };
}) => (
  <div className="po-board-layout-toggle split-orientation-switch">
    <Segmented
      label={labels.group}
      options={[
        { value: 'side', icon: 'view_column_2', label: labels.side },
        { value: 'stack', icon: 'view_agenda', label: labels.stack },
      ]}
      value={layout}
      onChange={onChange}
    />
  </div>
);
