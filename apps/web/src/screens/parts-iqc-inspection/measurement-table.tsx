import { Chip, Icon, TextField } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';

import { useInspectionCellSelection } from '../../patterns/inspection-cell-selection';
import { withUom } from '../iqc-inspection/uom-lookup';
import { inspectionPasteOf } from '../../patterns/inspection-grid-paste';
import { toleranceText } from '../../patterns/tolerance-text';
import { numberOf, type MeasurementEdit } from './form-state';
import { acceptanceOf, judgeDimension, judgeValue, type ItemJudgment } from './judgment';

type ItemSpec = components['schemas']['InspectionItemSpec'];

const t = messages.partsIqcInspection;

export const ItemNameCell = ({ item }: { item: ItemSpec }) => (
  <span className="iqc-inspection-item-cell">
    {item.requiredFlag && (
      <span className="iqc-inspection-required">
        <span aria-hidden="true">*</span>
        <span className="iqc-inspection-required-text">
          {messages.iqcInspection.measurements.requiredMark}
        </span>
      </span>
    )}
    <span className="iqc-inspection-item-name">{item.inspectionItemName}</span>
  </span>
);

export const specLines = (item: ItemSpec): [string, string] => {
  const fmt = (v: number): string => String(Number(v.toFixed(6)));
  const { targetValue: target, lowerLimit: lower, upperLimit: upper } = item;
  const range =
    lower != null && upper != null
      ? `${fmt(lower)} ~ ${fmt(upper)}`
      : lower != null
        ? `≥ ${fmt(lower)}`
        : upper != null
          ? `≤ ${fmt(upper)}`
          : '-';
  if (target == null || lower == null || upper == null)
    return [target == null ? '' : fmt(target), range];
  return [toleranceText(target, lower, upper), range];
};

export type RowState = 'err' | 'empty' | 'wait' | 'done';

export const rowStateOf = (
  put: number,
  count: number,
  outCount: number,
  acceptance: number,
): RowState =>
  outCount > acceptance ? 'err' : put === 0 ? 'empty' : put < count ? 'wait' : 'done';

export interface MeasurementTableProps {
  items: ItemSpec[];
  uomCodeOf?: (uomId: number) => string | null;
  values: Record<number, string[]>;
  versionAcceptance: number | null;
  judgments: Record<number, ItemJudgment>;
  disabled: boolean;
  onChange: (itemId: number, index: number, text: string) => void;
  onPasteValues?: (edits: MeasurementEdit[]) => void;
  onJudge: (itemId: number, judgment: ItemJudgment) => void;
  blockedNote?: string | null;
  headNote?: ReactNode;
  checkItems?: ItemSpec[];
  texts?: Record<number, string>;
  onText?: (item: ItemSpec, text: string) => void;
  defects?: Record<number, string>;
  onDefects?: (itemId: number, text: string) => void;
  minSamples?: number;
  isInvalidCell?: (itemId: number, sample: number) => boolean;
}

const JudgmentChips = ({
  item,
  picked,
  disabled,
  onJudge,
}: {
  item: ItemSpec;
  picked: ItemJudgment;
  disabled: boolean;
  onJudge: (itemId: number, judgment: ItemJudgment) => void;
}) => (
  <div className="parts-iqc-check-row" role="group" aria-label={item.inspectionItemName}>
    {(['ACCEPTED', 'REJECTED'] as const).map((value) => (
      <Chip
        key={value}
        variant="filter"
        data-judgment={value}
        aria-pressed={picked === value}
        selected={picked === value}
        disabled={disabled}
        onSelectedChange={(on) => onJudge(item.inspectionItemSpecId, on ? value : null)}
      >
        {value === 'ACCEPTED' ? t.ok : t.ng}
      </Chip>
    ))}
  </div>
);

export const isManualDimension = (item: ItemSpec): boolean => item.automaticJudgment === false;

export interface GridCell {
  row: number;
  sample: number | null;
}

export type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

const ARROW_KEYS: readonly string[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export const arrowTargetOf = <T extends GridCell>(
  cells: readonly T[],
  from: GridCell,
  key: ArrowKey,
  column: number,
): T | undefined => {
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    if (from.sample === null) return undefined;
    const want = from.sample + (key === 'ArrowLeft' ? -1 : 1);
    return cells.find((cell) => cell.row === from.row && cell.sample === want);
  }
  const down = key === 'ArrowDown';
  const want = from.sample ?? column;
  return cells
    .filter(
      (cell) =>
        (down ? cell.row > from.row : cell.row < from.row) &&
        (cell.sample === null || cell.sample === want),
    )
    .sort((a, b) => (down ? a.row - b.row : b.row - a.row))[0];
};

export const MeasurementTable = ({
  items,
  uomCodeOf,
  values,
  versionAcceptance,
  judgments,
  disabled,
  onChange,
  onPasteValues,
  onJudge,
  blockedNote = null,
  headNote = null,
  checkItems = [],
  texts = {},
  onText,
  defects,
  onDefects,
  minSamples = 1,
  isInvalidCell,
}: MeasurementTableProps) => {
  const columns = Math.max(minSamples, 1, ...items.map((item) => item.measurementCount));
  const total = items.length + checkItems.length;
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const lastColumn = useRef(0);

  const batchKeys = [
    ...items.flatMap((item) =>
      Array.from(
        { length: item.measurementCount },
        (_, sample) => `${item.inspectionItemSpecId}/${sample}`,
      ),
    ),
    ...checkItems
      .filter((item) => item.dataTypeCode === 'TEXT' && onText !== undefined)
      .map((item) => `${item.inspectionItemSpecId}/text`),
  ];
  const batch = useInspectionCellSelection(batchKeys, disabled);
  const applySelection = (text: string): boolean => {
    if (disabled || onPasteValues === undefined || batch.selected.size < 2) return false;
    const edits: MeasurementEdit[] = items
      .flatMap((item) =>
        Array.from({ length: item.measurementCount }, (_, sample) => ({
          itemId: item.inspectionItemSpecId,
          sample,
          text,
        })),
      )
      .filter((edit) => batch.selected.has(`${edit.itemId}/${edit.sample}`));
    edits.push(
      ...checkItems
        .filter((item) => batch.selected.has(`${item.inspectionItemSpecId}/text`))
        .map((item) => ({ itemId: item.inspectionItemSpecId, sample: null, text })),
    );
    onPasteValues(edits);
    return true;
  };

  const filled =
    items.filter((item) =>
      isManualDimension(item)
        ? (judgments[item.inspectionItemSpecId] ?? null) !== null
        : (values[item.inspectionItemSpecId] ?? []).some((text) => numberOf(text) !== null),
    ).length +
    checkItems.filter((item) => (judgments[item.inspectionItemSpecId] ?? null) !== null).length;

  const onEnter = (event: KeyboardEvent<HTMLInputElement>): void => {
    event.preventDefault();
    const cells = Array.from(
      bodyRef.current?.querySelectorAll<HTMLInputElement>('input[data-row]') ?? [],
    ).filter((input) => !input.disabled && !input.readOnly);
    const row = Number(event.currentTarget.dataset.row);
    const next = cells
      .filter((input) => Number(input.dataset.row) > row)
      .sort(
        (a, b) =>
          Number(a.dataset.row) - Number(b.dataset.row) ||
          Number(a.dataset.sample ?? 0) - Number(b.dataset.sample ?? 0),
      )[0];
    next?.focus();
    next?.select();
  };
  const onArrow = (event: KeyboardEvent<HTMLInputElement>, key: ArrowKey): void => {
    const input = event.currentTarget;
    const cells = Array.from(
      bodyRef.current?.querySelectorAll<HTMLInputElement>('input[data-row]') ?? [],
    )
      .filter((el) => !el.disabled)
      .map((el) => ({
        el,
        row: Number(el.dataset.row),
        sample: el.dataset.sample === undefined ? null : Number(el.dataset.sample),
      }));
    const from = cells.find((cell) => cell.el === input);
    if (from === undefined) return;
    const target = arrowTargetOf(cells, from, key, lastColumn.current);
    if (target === undefined) return;
    event.preventDefault();
    target.el.focus();
    target.el.select();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      onEnter(event);
      return;
    }
    if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    if (ARROW_KEYS.includes(event.key)) onArrow(event, event.key as ArrowKey);
  };

  return (
    <section {...batch.bind} className="parts-iqc-card" aria-labelledby="parts-iqc-dimension">
      <div className="parts-iqc-block-head">
        <div className="parts-iqc-head-title">
          <h3 id="parts-iqc-dimension">{t.dimension.heading}</h3>
          {headNote}
        </div>
        <span className="parts-iqc-muted">
          {total === 0 ? t.dimension.none : t.dimension.progress(filled, total)}
        </span>
      </div>
      {total === 0 ? null : (
        <div className="parts-iqc-grid-scroll">
          <table className="parts-iqc-grid">
            <thead>
              <tr>
                <th scope="col" className="parts-iqc-item">
                  {t.dimension.item}
                </th>
                <th scope="col" className="parts-iqc-name">
                  {t.dimension.content}
                </th>
                <th scope="col" className="parts-iqc-spec">
                  {t.dimension.spec}
                </th>
                <th scope="col" className="parts-iqc-range">
                  {t.dimension.range}
                </th>
                {items.length === 0 ? (
                  <th scope="col">{t.visual.checkValue}</th>
                ) : (
                  Array.from({ length: columns }, (_, i) => (
                    <th key={i} scope="col">
                      {t.dimension.sample(i + 1)}
                    </th>
                  ))
                )}
                <th scope="col" className="parts-iqc-verdict-head">
                  {t.dimension.judgment}
                </th>
              </tr>
            </thead>
            <tbody
              ref={bodyRef}
              onPaste={
                onPasteValues === undefined
                  ? undefined
                  : (event) => {
                      const edits = inspectionPasteOf(event, 'input[data-row]');
                      if (edits !== null)
                        onPasteValues(
                          edits.map(({ input, text }) => ({
                            itemId: Number(input.dataset.itemId),
                            sample:
                              input.dataset.sample === undefined
                                ? null
                                : Number(input.dataset.sample),
                            text,
                          })),
                        );
                    }
              }
            >
              {items.map((item, position) => {
                const row = values[item.inspectionItemSpecId] ?? [];
                const numbers = Array.from({ length: item.measurementCount }, (_, i) =>
                  numberOf(row[i]),
                );
                const { outCount } = judgeDimension(numbers, item, versionAcceptance);
                const put = numbers.filter((value) => value !== null).length;
                const manual = isManualDimension(item);
                const picked = judgments[item.inspectionItemSpecId] ?? null;
                const state: RowState = manual
                  ? picked === 'REJECTED'
                    ? 'err'
                    : picked === 'ACCEPTED'
                      ? 'done'
                      : put === 0
                        ? 'empty'
                        : 'wait'
                  : rowStateOf(
                      put,
                      item.measurementCount,
                      outCount,
                      acceptanceOf(item, versionAcceptance),
                    );
                const [nominal, range] = specLines(item);
                const unit =
                  item.uomId == null || uomCodeOf === undefined ? null : uomCodeOf(item.uomId);
                const withUnit = (value: string): string =>
                  value === '-' ? value : withUom(value, unit);
                return (
                  <tr
                    key={item.inspectionItemSpecId}
                    className={state === 'err' ? 'parts-iqc-row-ng' : undefined}
                  >
                    <th scope="row" title={t.dimension.state[state]} data-align="end">
                      {position + 1}
                    </th>
                    <td data-align="start" className="parts-iqc-name">
                      <ItemNameCell item={item} />
                    </td>
                    <td className="parts-iqc-spec">{nominal === '' ? '-' : withUnit(nominal)}</td>
                    <td className="parts-iqc-range">{withUnit(range)}</td>
                    {Array.from({ length: columns }, (_, i) => {
                      if (i >= item.measurementCount)
                        return <td key={i} className="parts-iqc-cell-off" aria-hidden="true" />;
                      const cellNg =
                        judgeValue(numbers[i] ?? null, item) === 'REJECTED' ||
                        (isInvalidCell?.(item.inspectionItemSpecId, i) ?? false);
                      return (
                        <td key={i} data-align="end">
                          <input
                            className={
                              cellNg ? 'parts-iqc-cell parts-iqc-cell-ng' : 'parts-iqc-cell'
                            }
                            inputMode="decimal"
                            aria-label={t.dimension.cell(position + 1, i + 1)}
                            aria-invalid={cellNg || undefined}
                            data-batch-cell={`${item.inspectionItemSpecId}/${i}`}
                            data-item-id={item.inspectionItemSpecId}
                            data-row={position}
                            data-sample={i}
                            value={row[i] ?? ''}
                            disabled={disabled}
                            onFocus={(event) => {
                              lastColumn.current = i;
                              event.currentTarget.select();
                            }}
                            onKeyDown={onKeyDown}
                            onChange={(event) => {
                              if (!applySelection(event.target.value))
                                onChange(item.inspectionItemSpecId, i, event.target.value);
                            }}
                          />
                        </td>
                      );
                    })}
                    <td
                      data-align="center"
                      className={
                        state === 'err'
                          ? 'parts-iqc-verdict parts-iqc-verdict-ng'
                          : state === 'done'
                            ? 'parts-iqc-verdict parts-iqc-verdict-ok'
                            : 'parts-iqc-verdict'
                      }
                    >
                      {manual ? (
                        <JudgmentChips
                          item={item}
                          picked={picked}
                          disabled={disabled}
                          onJudge={onJudge}
                        />
                      ) : state === 'err' ? (
                        t.judgment.REJECTED
                      ) : state === 'done' ? (
                        t.judgment.ACCEPTED
                      ) : (
                        <Chip
                          variant="status"
                          size="sm"
                          status="idle"
                          title={messages.iqcInspection.measurements.autoJudgmentTitle}
                        >
                          {messages.iqcInspection.measurements.autoJudgmentMark}
                        </Chip>
                      )}
                    </td>
                  </tr>
                );
              })}
              {checkItems.map((item, index) => {
                const picked = judgments[item.inspectionItemSpecId] ?? null;
                return (
                  <tr
                    key={item.inspectionItemSpecId}
                    className={picked === 'REJECTED' ? 'parts-iqc-row-ng' : undefined}
                  >
                    <th scope="row" data-align="end">
                      {items.length + index + 1}
                    </th>
                    <td data-align="start" className="parts-iqc-name">
                      <ItemNameCell item={item} />
                    </td>
                    <td className="parts-iqc-spec">-</td>
                    <td className="parts-iqc-range">-</td>
                    <td
                      colSpan={items.length === 0 ? 1 : columns}
                      className="parts-iqc-check-value"
                    >
                      <div className="parts-iqc-check-fields">
                        {item.dataTypeCode === 'TEXT' && onText !== undefined && (
                          <TextField
                            fullWidth
                            aria-label={t.visual.checkValueLabel(item.inspectionItemName)}
                            data-batch-cell={`${item.inspectionItemSpecId}/text`}
                            data-item-id={item.inspectionItemSpecId}
                            data-row={items.length + index}
                            value={texts[item.inspectionItemSpecId] ?? ''}
                            maxLength={200}
                            disabled={disabled}
                            onKeyDown={onKeyDown}
                            onChange={(event) => {
                              if (!applySelection(event.target.value))
                                onText(item, event.target.value);
                            }}
                          />
                        )}
                        {picked === 'REJECTED' &&
                          defects !== undefined &&
                          onDefects !== undefined && (
                            <TextField
                              className="parts-iqc-defects"
                              type="number"
                              min={1}
                              step={1}
                              label={t.visual.defects}
                              required
                              aria-label={t.visual.defectsLabel(item.inspectionItemName)}
                              value={defects[item.inspectionItemSpecId] ?? ''}
                              disabled={disabled}
                              onChange={(event) =>
                                onDefects(item.inspectionItemSpecId, event.target.value)
                              }
                            />
                          )}
                      </div>
                    </td>
                    <td
                      className={
                        picked === 'ACCEPTED'
                          ? 'parts-iqc-verdict parts-iqc-verdict-ok'
                          : 'parts-iqc-verdict'
                      }
                      data-align="center"
                    >
                      <JudgmentChips
                        item={item}
                        picked={picked}
                        disabled={disabled}
                        onJudge={onJudge}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {blockedNote !== null && (
        <p className="iqc-inspection-action-note" data-tone="info">
          <Icon name="info" size={14} aria-hidden />
          {blockedNote}
        </p>
      )}
    </section>
  );
};
