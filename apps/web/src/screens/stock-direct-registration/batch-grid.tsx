import { Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { flushSync } from 'react-dom';

import { ItemSpec } from '../../patterns/item-spec';
import { formatQty, parseQtyInput } from '../../patterns/package-qty';
import {
  BATCH_FIELDS,
  cellsIn,
  fillDownCells,
  isBlankRow,
  isGridPaste,
  isSingleCell,
  lastFilledIndex,
  MAX_BATCH_LINES,
  rangeHas,
  rangeOf,
  sameCells,
  splitClipboard,
  tileCells,
  toClipboard,
  type BatchField,
  type BatchRow,
  type CellPoint,
  type CellRange,
} from './batch-rows';
import {
  SuggestList,
  isSuggestField,
  useSuggestions,
  type SuggestField,
  type SuggestOption,
} from './batch-suggest';
import { divides } from './form';
import type { Warehouse } from './types';

const t = messages.stockDirectRegistration.batch;

export interface RowIssue {
  field: BatchField | null;
  message: string;
}

export interface RowResult {
  issues: RowIssue[];
  itemName: string | null;
  uomCode: string | null;
  lotCount: number | null;
}

export interface RowLookup {
  itemName: string | null;
  uomCode: string | null;
}

type CellKind = 'text' | 'number' | 'date';

const CELL_KIND: Record<BatchField, CellKind> = {
  itemCode: 'text',
  lotTypeCode: 'text',
  warehouseCode: 'text',
  locationCode: 'text',
  quantity: 'number',
  manufacturedOn: 'date',
  packageUomCode: 'text',
  packageCount: 'number',
  remarks: 'text',
};

const COLUMN_LABEL: Record<BatchField, string> = {
  itemCode: t.columns.itemCode,
  lotTypeCode: t.columns.lotTypeCode,
  warehouseCode: t.columns.warehouseCode,
  locationCode: t.columns.locationCode,
  quantity: t.columns.quantity,
  manufacturedOn: t.columns.manufacturedOn,
  packageUomCode: t.columns.packageUomCode,
  packageCount: t.columns.packageCount,
  remarks: t.columns.remarks,
};

export const fieldLabel = (field: BatchField | null): string =>
  field === null ? '—' : COLUMN_LABEL[field];

const qtyPerPackageText = (row: BatchRow): string => {
  const quantity = parseQtyInput(row.quantity);
  const count = parseQtyInput(row.packageCount);
  if (
    quantity === null ||
    count === null ||
    quantity <= 0 ||
    !Number.isInteger(count) ||
    count < 1
  ) {
    return '';
  }
  return divides(quantity, count) ? formatQty(quantity / count) : '';
};

interface OpenSuggest {
  index: number;
  field: SuggestField;
  text: string;
  active: number;
}

export const cellId = (gridId: string, row: number, field: BatchField): string =>
  `${gridId}-r${String(row)}-${field}`;

interface RowSuggest {
  field: SuggestField;
  listId: string;
  active: number;
}

interface RowProps {
  gridId: string;
  index: number;
  row: BatchRow;
  result: RowResult | undefined;
  lookup: RowLookup | undefined;
  suggest: RowSuggest | undefined;
  selLeft: number;
  selRight: number;
  onEdit: (key: string, field: BatchField, value: string) => void;
  onType: (index: number, field: SuggestField, value: string) => void;
  onFind: (index: number, field: SuggestField) => void;
  onFocusCell: (index: number, field: BatchField, value: string) => void;
  onBlurCell: (index: number, field: BatchField, value: string) => void;
  onPaste: (index: number, field: BatchField, event: ClipboardEvent<HTMLInputElement>) => void;
  onCopy: (
    index: number,
    field: BatchField,
    event: ClipboardEvent<HTMLInputElement>,
    cut: boolean,
  ) => void;
  onMouseDownCell: (index: number, field: BatchField, event: MouseEvent<HTMLInputElement>) => void;
  onKeyDown: (index: number, field: BatchField, event: KeyboardEvent<HTMLInputElement>) => void;
  onRemove: (key: string) => void;
}

const GridRow = memo(function GridRow({
  gridId,
  index,
  row,
  result,
  lookup,
  suggest,
  selLeft,
  selRight,
  onEdit,
  onType,
  onFind,
  onFocusCell,
  onBlurCell,
  onPaste,
  onCopy,
  onMouseDownCell,
  onKeyDown,
  onRemove,
}: RowProps) {
  const blank = isBlankRow(row);
  const errorFields = new Set(result?.issues.map((issue) => issue.field) ?? []);
  const itemName = result?.itemName ?? lookup?.itemName ?? null;
  const uomCode = result?.uomCode ?? lookup?.uomCode ?? null;
  const input = (field: BatchField) => {
    const searchable = isSuggestField(field);
    const open = suggest !== undefined && suggest.field === field;
    const column = BATCH_FIELDS.indexOf(field);
    const selected = column >= selLeft && column <= selRight;
    return (
      <td
        key={field}
        className={[
          'sdr-batch-cell',
          errorFields.has(field) ? 'sdr-batch-cell-error' : '',
          selected ? 'sdr-batch-cell-selected' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        data-kind={CELL_KIND[field]}
        data-align={
          field === 'itemCode' || field === 'warehouseCode' || field === 'remarks'
            ? 'start'
            : undefined
        }
        data-searchable={searchable || undefined}
        data-cell-row={index}
        data-cell-field={column}
      >
        <input
          id={cellId(gridId, index, field)}
          className="sdr-batch-input"
          role={searchable ? 'combobox' : undefined}
          aria-label={t.cellLabel(index + 1, COLUMN_LABEL[field])}
          aria-invalid={errorFields.has(field) || undefined}
          aria-autocomplete={searchable ? 'list' : undefined}
          aria-expanded={searchable ? open : undefined}
          aria-controls={open ? suggest.listId : undefined}
          aria-activedescendant={
            open && suggest.active >= 0 ? `${suggest.listId}-${String(suggest.active)}` : undefined
          }
          inputMode={CELL_KIND[field] === 'number' ? 'decimal' : undefined}
          autoComplete="off"
          spellCheck={false}
          value={row[field]}
          onChange={(event) => {
            onEdit(row.key, field, event.target.value);
            if (searchable) onType(index, field, event.target.value);
          }}
          onPaste={(event) => onPaste(index, field, event)}
          onCopy={(event) => onCopy(index, field, event, false)}
          onCut={(event) => onCopy(index, field, event, true)}
          onMouseDown={(event) => onMouseDownCell(index, field, event)}
          onKeyDown={(event) => onKeyDown(index, field, event)}
          onFocus={(event) => onFocusCell(index, field, event.target.value)}
          onBlur={(event) => onBlurCell(index, field, event.target.value)}
        />
        {searchable && (
          <button
            type="button"
            className="sdr-batch-find"
            tabIndex={-1}
            aria-label={t.suggest.find(index + 1, COLUMN_LABEL[field])}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onFind(index, field)}
          >
            <Icon name="search" size={16} aria-hidden />
          </button>
        )}
      </td>
    );
  };
  return (
    <tr className={blank ? 'sdr-batch-row-blank' : undefined}>
      <td className="sdr-batch-ro" data-align="end">
        {index + 1}
      </td>
      {input('itemCode')}
      <td data-align="start" className="sdr-batch-ro">
        {blank ? '' : (itemName ?? '—')}
      </td>
      <td data-align="start" className="sdr-batch-ro">
        {itemName === null ? blank ? '' : '—' : <ItemSpec of={{ itemCode: row.itemCode }} />}
      </td>
      {input('lotTypeCode')}
      {input('warehouseCode')}
      {input('locationCode')}
      {input('quantity')}
      <td className="sdr-batch-ro">{blank ? '' : (uomCode ?? '—')}</td>
      {input('packageUomCode')}
      {input('packageCount')}
      <td className="sdr-batch-ro" data-align="end">
        {qtyPerPackageText(row)}
      </td>
      <td className="sdr-batch-ro" data-align="end">
        {result?.lotCount === null || result?.lotCount === undefined
          ? ''
          : formatQty(result.lotCount)}
      </td>
      {input('manufacturedOn')}
      {input('remarks')}
      <td data-align="center">
        {!blank && (
          <IconButton
            icon="close"
            size="sm"
            aria-label={t.removeRow(index + 1)}
            onClick={() => onRemove(row.key)}
          />
        )}
      </td>
    </tr>
  );
});

export interface BatchGridProps {
  gridId: string;
  rows: readonly BatchRow[];
  results: ReadonlyMap<string, RowResult>;
  lookups: ReadonlyMap<string, RowLookup>;
  itemTypes: readonly string[];
  warehouses: readonly Warehouse[];
  onEdit: (key: string, field: BatchField, value: string) => void;
  onCommitItem: (key: string, value: string) => void;
  onWriteCells: (at: CellPoint, cells: readonly (readonly string[])[]) => void;
  onRemove: (key: string) => void;
}

interface Selection {
  anchor: CellPoint;
  extent: CellPoint;
}

const LAST_FIELD = BATCH_FIELDS.length - 1;
const DRAG_EDGE = 8;
const DRAG_SCROLL_X = 60;
const DRAG_SCROLL_MS = 50;

const ARROW_STEP: Partial<Record<string, CellPoint>> = {
  ArrowUp: { row: -1, field: 0 },
  ArrowDown: { row: 1, field: 0 },
  ArrowLeft: { row: 0, field: -1 },
  ArrowRight: { row: 0, field: 1 },
};

const clampPoint = (point: CellPoint, rowCount: number): CellPoint => ({
  row: Math.min(Math.max(point.row, 0), Math.max(0, rowCount - 1)),
  field: Math.min(Math.max(point.field, 0), LAST_FIELD),
});

const samePoint = (a: CellPoint, b: CellPoint): boolean => a.row === b.row && a.field === b.field;

const FALLBACK_ROW_HEIGHT = 28;
const OVERSCAN_ROWS = 20;
const FALLBACK_VIEW_ROWS = 40;
const COLUMN_COUNT = 15;

const revealers = new Map<string, (row: number) => void>();

const cellInput = (gridId: string, row: number, field: BatchField): HTMLInputElement | null => {
  const target = document.getElementById(cellId(gridId, row, field));
  return target instanceof HTMLInputElement ? target : null;
};

export const focusCell = (gridId: string, row: number, field: BatchField): boolean => {
  let target = cellInput(gridId, row, field);
  if (target === null) {
    revealers.get(gridId)?.(row);
    target = cellInput(gridId, row, field);
  }
  if (target === null) return false;
  target.focus();
  target.select();
  return true;
};

const SpacerRow = ({ height }: { height: number }) => (
  <tr className="sdr-batch-spacer" aria-hidden="true">
    <td colSpan={COLUMN_COUNT} style={{ height }} />
  </tr>
);

export const BatchGrid = ({
  gridId,
  rows,
  results,
  lookups,
  itemTypes,
  warehouses,
  onEdit,
  onCommitItem,
  onWriteCells,
  onRemove,
}: BatchGridProps) => {
  const [suggest, setSuggest] = useState<OpenSuggest | null>(null);
  const listId = `${gridId}-suggest`;
  const result = useSuggestions(
    suggest === null
      ? null
      : {
          field: suggest.field,
          text: suggest.text,
          warehouseCode: rows[suggest.index]?.warehouseCode ?? '',
        },
    itemTypes,
    warehouses,
  );
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const suggestRef = useRef(suggest);
  suggestRef.current = suggest;
  const optionsRef = useRef(result.options);
  optionsRef.current = result.options;
  const parentRef = useRef({ onEdit, onCommitItem, onWriteCells, onRemove });
  parentRef.current = { onEdit, onCommitItem, onWriteCells, onRemove };
  const [selection, setSelection] = useState<Selection | null>(null);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const extendingRef = useRef(false);
  const stopDragRef = useRef<((finished: boolean) => void) | null>(null);
  const editRow = useCallback<BatchGridProps['onEdit']>(
    (...args) => parentRef.current.onEdit(...args),
    [],
  );
  const commitItem = useCallback<BatchGridProps['onCommitItem']>(
    (...args) => parentRef.current.onCommitItem(...args),
    [],
  );
  const removeRow = useCallback<BatchGridProps['onRemove']>(
    (...args) => parentRef.current.onRemove(...args),
    [],
  );
  const committed = useRef(new Map<string, string>());
  const scrollRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 0 });
  const [rowHeight, setRowHeight] = useState(FALLBACK_ROW_HEIGHT);
  const rowHeightRef = useRef(rowHeight);
  rowHeightRef.current = rowHeight;

  useLayoutEffect(() => {
    const measured = scrollRef.current?.querySelector<HTMLElement>(
      'tbody tr:not(.sdr-batch-spacer)',
    )?.offsetHeight;
    if (measured !== undefined && measured > 0 && measured !== rowHeight) setRowHeight(measured);
  });

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (scroller === null) return undefined;
    const update = (): void => {
      const next = { top: scroller.scrollTop, height: scroller.clientHeight };
      setView((current) =>
        current.top === next.top && current.height === next.height ? current : next,
      );
    };
    update();
    scroller.addEventListener('scroll', update, { passive: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    resize?.observe(scroller);
    return () => {
      scroller.removeEventListener('scroll', update);
      resize?.disconnect();
    };
  }, []);

  const reveal = useCallback((row: number) => {
    const scroller = scrollRef.current;
    if (scroller === null) return;
    scroller.scrollTop = Math.max(0, row * rowHeightRef.current - scroller.clientHeight / 2);
    flushSync(() => setView({ top: scroller.scrollTop, height: scroller.clientHeight }));
  }, []);

  useEffect(() => {
    revealers.set(gridId, reveal);
    return () => {
      revealers.delete(gridId);
    };
  }, [gridId, reveal]);

  useEffect(() => () => stopDragRef.current?.(false), []);

  const select = useCallback((anchor: CellPoint, extent: CellPoint) => {
    setSelection((current) =>
      current !== null && samePoint(current.anchor, anchor) && samePoint(current.extent, extent)
        ? current
        : { anchor, extent },
    );
  }, []);

  const currentRange = useCallback((): CellRange | null => {
    const current = selectionRef.current;
    if (current === null) return null;
    const count = rowsRef.current.length;
    return rangeOf(clampPoint(current.anchor, count), clampPoint(current.extent, count));
  }, []);

  const rangeAt = useCallback(
    (here: CellPoint): CellRange => {
      const range = currentRange();
      return range !== null && rangeHas(range, here) ? range : rangeOf(here, here);
    },
    [currentRange],
  );

  const focusExtent = useCallback(
    (point: CellPoint) => {
      const field = BATCH_FIELDS[point.field];
      if (field === undefined) return;
      extendingRef.current = true;
      try {
        focusCell(gridId, point.row, field);
      } finally {
        extendingRef.current = false;
      }
    },
    [gridId],
  );

  const write = useCallback((at: CellPoint, cells: readonly (readonly string[])[]) => {
    if (cells.length > 0) parentRef.current.onWriteCells(at, cells);
  }, []);

  const pointAt = useCallback((x: number, y: number): CellPoint | null => {
    const scroller = scrollRef.current;
    if (scroller === null || typeof document.elementFromPoint !== 'function') return null;
    const box = scroller.getBoundingClientRect();
    const headerHeight = scroller.querySelector('thead')?.getBoundingClientRect().height ?? 0;
    const left = box.left + scroller.clientLeft;
    const top = box.top + scroller.clientTop + headerHeight;
    const right = box.left + scroller.clientLeft + scroller.clientWidth - 1;
    const bottom = box.top + scroller.clientTop + scroller.clientHeight - 1;
    const cell = document
      .elementFromPoint(Math.min(Math.max(x, left), right), Math.min(Math.max(y, top), bottom))
      ?.closest<HTMLElement>('td[data-cell-row]');
    if (cell === null || cell === undefined || !scroller.contains(cell)) return null;
    return { row: Number(cell.dataset.cellRow), field: Number(cell.dataset.cellField) };
  }, []);

  const startDrag = useCallback(
    (anchor: CellPoint) => {
      stopDragRef.current?.(false);
      const scroller = scrollRef.current;
      if (scroller === null) return;
      const pointer = { x: 0, y: 0, moved: false };
      let extent = anchor;
      const track = (): void => {
        const point = pointAt(pointer.x, pointer.y);
        if (point === null) return;
        extent = point;
        select(anchor, point);
      };
      const onMove = (event: globalThis.MouseEvent): void => {
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.moved = true;
        track();
      };
      const timer = window.setInterval(() => {
        if (!pointer.moved) return;
        const box = scroller.getBoundingClientRect();
        const headerBottom =
          box.top + (scroller.querySelector('thead')?.getBoundingClientRect().height ?? 0);
        const before = { top: scroller.scrollTop, left: scroller.scrollLeft };
        if (pointer.y > box.bottom - DRAG_EDGE) scroller.scrollTop += rowHeightRef.current;
        else if (pointer.y < headerBottom) scroller.scrollTop -= rowHeightRef.current;
        if (pointer.x > box.right - DRAG_EDGE) scroller.scrollLeft += DRAG_SCROLL_X;
        else if (pointer.x < box.left + DRAG_EDGE) scroller.scrollLeft -= DRAG_SCROLL_X;
        if (scroller.scrollTop !== before.top || scroller.scrollLeft !== before.left) track();
      }, DRAG_SCROLL_MS);
      const stop = (finished: boolean): void => {
        window.clearInterval(timer);
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        stopDragRef.current = null;
        const active = document.activeElement;
        if (finished && !(active instanceof HTMLInputElement && scroller.contains(active))) {
          focusExtent(extent);
        }
      };
      const onUp = (): void => stop(true);
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
      stopDragRef.current = stop;
    },
    [focusExtent, pointAt, select],
  );

  const viewRows = view.height > 0 ? Math.ceil(view.height / rowHeight) : FALLBACK_VIEW_ROWS;
  const firstVisible = Math.floor(view.top / rowHeight);
  const start = Math.max(0, Math.min(firstVisible - OVERSCAN_ROWS, rows.length - viewRows));
  const end = Math.min(rows.length, firstVisible + viewRows + OVERSCAN_ROWS);

  const openSuggest = useCallback((index: number, field: SuggestField, text: string) => {
    setSuggest({ index, field, text, active: -1 });
  }, []);

  const pick = useCallback(
    (option: SuggestOption) => {
      const open = suggestRef.current;
      const row = open === null ? undefined : rowsRef.current[open.index];
      if (open === null || row === undefined) return;
      editRow(row.key, open.field, option.code);
      if (open.field === 'itemCode') {
        committed.current.set(row.key, option.code);
        commitItem(row.key, option.code);
      }
      setSuggest(null);
    },
    [commitItem, editRow],
  );

  const handleFind = useCallback(
    (index: number, field: SuggestField) => {
      focusCell(gridId, index, field);
      openSuggest(index, field, '');
    },
    [gridId, openSuggest],
  );

  const handleFocus = useCallback(
    (index: number, field: BatchField, value: string) => {
      const row = rowsRef.current[index];
      if (field === 'itemCode' && row !== undefined) committed.current.set(row.key, value.trim());
      if (extendingRef.current || stopDragRef.current !== null) return;
      const here = { row: index, field: BATCH_FIELDS.indexOf(field) };
      select(here, here);
    },
    [select],
  );

  const handleMouseDown = useCallback(
    (index: number, field: BatchField, event: MouseEvent<HTMLInputElement>) => {
      if (event.button !== 0) return;
      const here = { row: index, field: BATCH_FIELDS.indexOf(field) };
      if (event.shiftKey) {
        event.preventDefault();
        const current = selectionRef.current;
        select(current === null ? here : clampPoint(current.anchor, rowsRef.current.length), here);
        focusExtent(here);
        return;
      }
      select(here, here);
      startDrag(here);
    },
    [focusExtent, select, startDrag],
  );

  const handleBlur = useCallback(
    (index: number, field: BatchField, value: string) => {
      setSuggest((open) =>
        open !== null && open.index === index && open.field === field ? null : open,
      );
      const row = rowsRef.current[index];
      if (field !== 'itemCode' || row === undefined) return;
      const code = value.trim();
      if (committed.current.get(row.key) === code) return;
      committed.current.set(row.key, code);
      commitItem(row.key, code);
    },
    [commitItem],
  );

  const handleSuggestKey = useCallback(
    (index: number, field: BatchField, event: KeyboardEvent<HTMLInputElement>): boolean => {
      const open = suggestRef.current;
      if (open === null || open.index !== index || open.field !== field) {
        if (
          isSuggestField(field) &&
          (event.key === 'F4' || (event.altKey && event.key === 'ArrowDown'))
        ) {
          event.preventDefault();
          openSuggest(index, field, '');
          return true;
        }
        return false;
      }
      const count = optionsRef.current.length;
      switch (event.key) {
        case 'ArrowDown':
          event.preventDefault();
          setSuggest({ ...open, active: Math.min(count - 1, open.active + 1) });
          return true;
        case 'ArrowUp':
          event.preventDefault();
          setSuggest({ ...open, active: Math.max(-1, open.active - 1) });
          return true;
        case 'Escape':
          event.preventDefault();
          setSuggest(null);
          return true;
        case 'Enter': {
          const option = optionsRef.current[open.active];
          if (option === undefined) {
            setSuggest(null);
            return false;
          }
          event.preventDefault();
          pick(option);
          return true;
        }
        default:
          return false;
      }
    },
    [openSuggest, pick],
  );
  const handlePaste = useCallback(
    (index: number, field: BatchField, event: ClipboardEvent<HTMLInputElement>) => {
      const text = event.clipboardData.getData('text/plain');
      const range = rangeAt({ row: index, field: BATCH_FIELDS.indexOf(field) });
      if (isSingleCell(range) && !isGridPaste(text)) return;
      const cells = tileCells(splitClipboard(text), range);
      if (cells.length === 0) return;
      event.preventDefault();
      const at = { row: range.top, field: range.left };
      write(at, cells);
      const width = Math.max(1, ...cells.map((values) => values.length));
      select(at, {
        row: Math.min(at.row + cells.length - 1, MAX_BATCH_LINES - 1),
        field: Math.min(at.field + width - 1, LAST_FIELD),
      });
    },
    [rangeAt, select, write],
  );

  const handleCopy = useCallback(
    (index: number, field: BatchField, event: ClipboardEvent<HTMLInputElement>, cut: boolean) => {
      const range = rangeAt({ row: index, field: BATCH_FIELDS.indexOf(field) });
      if (isSingleCell(range)) return;
      event.preventDefault();
      event.clipboardData.setData('text/plain', toClipboard(cellsIn(rowsRef.current, range)));
      if (cut) write({ row: range.top, field: range.left }, sameCells(range, ''));
    },
    [rangeAt, write],
  );

  const extend = useCallback(
    (here: CellPoint, step: CellPoint, toEdge: boolean) => {
      const current = selectionRef.current;
      const range = currentRange();
      const kept = current !== null && range !== null && rangeHas(range, here);
      const count = rowsRef.current.length;
      const anchor = kept ? clampPoint(current.anchor, count) : here;
      const from = kept ? clampPoint(current.extent, count) : here;
      let { row, field } = { row: from.row + step.row, field: from.field + step.field };
      if (toEdge) {
        const last = lastFilledIndex(rowsRef.current);
        if (step.row > 0) row = from.row < last ? last : count - 1;
        if (step.row < 0) row = 0;
        if (step.field > 0) field = LAST_FIELD;
        if (step.field < 0) field = 0;
      }
      const extent = clampPoint({ row, field }, count);
      select(anchor, extent);
      focusExtent(extent);
    },
    [currentRange, focusExtent, select],
  );

  const handleKeyDown = useCallback(
    (index: number, field: BatchField, event: KeyboardEvent<HTMLInputElement>) => {
      if (event.nativeEvent.isComposing) return;
      if (handleSuggestKey(index, field, event)) return;
      const column = BATCH_FIELDS.indexOf(field);
      const here = { row: index, field: column };
      const input = event.currentTarget;
      const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
      const atEnd =
        input.selectionStart === input.value.length && input.selectionEnd === input.value.length;
      const wholeText =
        input.value === '' ||
        (input.selectionStart === 0 && input.selectionEnd === input.value.length);
      const range = rangeAt(here);
      const multi = !isSingleCell(range);
      const mod = event.ctrlKey || event.metaKey;
      const step = ARROW_STEP[event.key];
      if (step !== undefined && event.shiftKey && !event.altKey) {
        if (step.field !== 0 && !multi && !mod && !wholeText) return;
        event.preventDefault();
        extend(here, step, mod);
        return;
      }
      if (mod && event.key === 'Enter') {
        event.preventDefault();
        if (multi) write({ row: range.top, field: range.left }, sameCells(range, input.value));
        return;
      }
      if (mod && !event.shiftKey && !event.altKey && event.code === 'KeyD') {
        event.preventDefault();
        const fill = fillDownCells(rowsRef.current, range);
        if (fill !== null) write(fill.at, fill.cells);
        return;
      }
      if (multi && event.key === 'Delete') {
        event.preventDefault();
        write({ row: range.top, field: range.left }, sameCells(range, ''));
        return;
      }
      if (multi && event.key === 'Escape') {
        event.preventDefault();
        select(here, here);
        return;
      }
      const move = (row: number, next: number): void => {
        const nextField = BATCH_FIELDS[next];
        if (nextField === undefined) return;
        if (focusCell(gridId, row, nextField)) event.preventDefault();
      };
      switch (event.key) {
        case 'ArrowUp':
          move(index - 1, column);
          break;
        case 'ArrowDown':
          move(index + 1, column);
          break;
        case 'Enter':
          move(event.shiftKey ? index - 1 : index + 1, column);
          break;
        case 'ArrowLeft':
          if (atStart || input.value === '') move(index, column - 1);
          break;
        case 'ArrowRight':
          if (atEnd || input.value === '') move(index, column + 1);
          break;
        default:
          break;
      }
    },
    [extend, gridId, handleSuggestKey, rangeAt, select, write],
  );

  const highlight = (() => {
    if (selection === null) return null;
    const range = rangeOf(
      clampPoint(selection.anchor, rows.length),
      clampPoint(selection.extent, rows.length),
    );
    return isSingleCell(range) ? null : range;
  })();

  return (
    <div className="sdr-batch-grid-scroll" ref={scrollRef}>
      <table className="sdr-batch-grid" id={gridId}>
        <colgroup>
          <col style={{ width: '44px' }} />
          <col style={{ width: '130px' }} />
          <col style={{ width: '170px' }} />
          <col style={{ width: '160px' }} />
          <col style={{ width: '84px' }} />
          <col style={{ width: '96px' }} />
          <col style={{ width: '140px' }} />
          <col style={{ width: '96px' }} />
          <col style={{ width: '56px' }} />
          <col style={{ width: '84px' }} />
          <col style={{ width: '72px' }} />
          <col style={{ width: '84px' }} />
          <col style={{ width: '64px' }} />
          <col style={{ width: '104px' }} />
          <col style={{ width: '180px' }} />
          <col style={{ width: '44px' }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{t.columns.index}</th>
            <th scope="col">{t.columns.itemCode}</th>
            <th scope="col">{t.columns.itemName}</th>
            <th scope="col">{messages.common.itemSpec}</th>
            <th scope="col">{t.columns.lotTypeCode}</th>
            <th scope="col">{t.columns.warehouseCode}</th>
            <th scope="col">{t.columns.locationCode}</th>
            <th scope="col">{t.columns.quantity}</th>
            <th scope="col">{t.columns.uom}</th>
            <th scope="col">{t.columns.packageUomCode}</th>
            <th scope="col">{t.columns.packageCount}</th>
            <th scope="col">{t.columns.qtyPerPackage}</th>
            <th scope="col">{t.columns.lotCount}</th>
            <th scope="col">{t.columns.manufacturedOn}</th>
            <th scope="col">{t.columns.remarks}</th>
            <th scope="col">
              <span className="sdr-batch-sr">{t.columns.remove}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {start > 0 && <SpacerRow height={start * rowHeight} />}
          {rows.slice(start, end).map((row, offset) => {
            const index = start + offset;
            const inRange =
              highlight !== null && index >= highlight.top && index <= highlight.bottom;
            return (
              <GridRow
                key={row.key}
                gridId={gridId}
                index={index}
                row={row}
                result={results.get(row.key)}
                lookup={lookups.get(row.itemCode.trim().toLowerCase())}
                suggest={
                  suggest?.index === index
                    ? { field: suggest.field, listId, active: suggest.active }
                    : undefined
                }
                selLeft={inRange ? highlight.left : -1}
                selRight={inRange ? highlight.right : -1}
                onEdit={editRow}
                onType={openSuggest}
                onFind={handleFind}
                onFocusCell={handleFocus}
                onBlurCell={handleBlur}
                onPaste={handlePaste}
                onCopy={handleCopy}
                onMouseDownCell={handleMouseDown}
                onKeyDown={handleKeyDown}
                onRemove={removeRow}
              />
            );
          })}
          {end < rows.length && <SpacerRow height={(rows.length - end) * rowHeight} />}
        </tbody>
      </table>
      {suggest !== null && (
        <SuggestList
          id={listId}
          anchorId={cellId(gridId, suggest.index, suggest.field)}
          label={t.suggest.list(COLUMN_LABEL[suggest.field])}
          result={result}
          active={suggest.active}
          onPick={pick}
        />
      )}
    </div>
  );
};
