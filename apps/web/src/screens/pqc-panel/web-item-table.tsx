import { Button, Chip, Table, TextField, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useInspectionCellSelection } from '../../patterns/inspection-cell-selection';
import { inspectionPasteOf } from '../../patterns/inspection-grid-paste';
import { navigateInspectionGrid } from '../../patterns/inspection-grid-navigation';
import { lacksLimits, standsAutomatically } from '../pqc-inspection/auto-judgment';
import { isKnownCode, type CodeOption } from '../pqc-inspection/code-options';
import {
  DATA_TYPES,
  EMPTY_MEASUREMENT_DRAFT,
  isValueInvalid,
  withMeasuredValue,
  judgedCount,
  type MeasurementDrafts,
} from '../pqc-inspection/measurement-draft';
import {
  isOutOfSpec,
  type MeasurementRow,
  type SpecRange,
} from '../pqc-inspection/measurement-rows';

const t = messages.pqcInspectionRegister.web.items;
const tMeasure = messages.pqcInspection.measurements;
const empty = messages.pqcInspection.emptyValue;

export interface WebItemTableProps {
  rows: MeasurementRow[];
  drafts: MeasurementDrafts;
  onPasteDrafts?: (next: MeasurementDrafts) => void;
  onValueChange: (key: string, value: string) => void;
  onJudgmentChange: (key: string, judgment: string) => void;
  judgmentOptions: CodeOption[];
  uomCodeOf: (uomId: number | null) => string | null;
  isLoading: boolean;
  isLocked: boolean;
  inStep?: boolean;
  footer?: ReactNode;
  visibleRows?: MeasurementRow[];
  onValueFocus?: (key: string) => void;
  onValueEnter?: (key: string) => void;
  targetKey?: string | null;
}

const tidy = (value: number): number => Number(value.toFixed(6));

export const describeSpec = (spec: SpecRange, unit: string | null): string => {
  const { target, lower, upper } = spec;
  let text: string | null = null;

  if (
    target !== null &&
    lower !== null &&
    upper !== null &&
    tidy(target - lower) === tidy(upper - target)
  ) {
    text = t.tolerance(target, tidy(target - lower));
  } else {
    const limits =
      lower !== null && upper !== null
        ? tMeasure.range(lower, upper)
        : lower !== null
          ? tMeasure.atLeast(lower)
          : upper !== null
            ? tMeasure.atMost(upper)
            : null;
    text =
      limits === null
        ? target === null
          ? null
          : t.target(target)
        : target === null
          ? limits
          : t.withTarget(limits, target);
  }

  if (text === null) return empty;
  return unit === null ? text : `${text} ${unit}`;
};

export const WebItemTable = ({
  rows,
  drafts,
  onPasteDrafts,
  onValueChange,
  onJudgmentChange,
  judgmentOptions,
  uomCodeOf,
  isLoading,
  isLocked,
  inStep = false,
  footer = null,
  visibleRows,
  onValueFocus,
  targetKey = null,
}: WebItemTableProps) => {
  const batch = useInspectionCellSelection(
    rows.filter((row) => row.dataTypeCode !== DATA_TYPES.boolean).map((row) => row.key),
    isLocked,
  );
  const multiSample = rows.some((row) => row.sampleCount > 1);
  const columns: Column<MeasurementRow>[] = [
    {
      key: 'no',
      header: t.columns.no,
      align: 'center',
      width: '6%',
      render: (row) => String(row.displayNo),
    },
    {
      key: 'item',
      header: t.columns.item,
      width: '30%',
      render: (row) => (
        <span className="pqc-web-item-cell">
          {row.required && (
            <Chip variant="status" size="sm" status="idle">
              {tMeasure.requiredMark}
            </Chip>
          )}
          <span className="pqc-web-item-name">{row.itemName}</span>
        </span>
      ),
    },
    {
      key: 'spec',
      header: t.columns.spec,
      width: '16%',
      render: (row) => {
        const text = describeSpec(row.spec, uomCodeOf(row.spec.uomId));
        const { target, lower, upper } = row.spec;
        const symmetric =
          target !== null &&
          lower !== null &&
          upper !== null &&
          tidy(target - lower) === tidy(upper - target);
        return symmetric ? (
          <span className="pqc-web-spec-cell">
            <span>{text}</span>
            <span>{tMeasure.range(lower, upper)}</span>
          </span>
        ) : (
          text
        );
      },
    },
    {
      key: 'value',
      header: multiSample ? t.columns.value : t.columns.valueSingle,
      width: '30%',
      align: 'center',
      render: (row) => {
        const draft = drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT;
        if (row.dataTypeCode === DATA_TYPES.boolean) return null;
        return (
          <span className="pqc-web-value-cell">
            {multiSample && <span className="parts-iqc-muted">{t.sampleTag(row.sampleNo)}</span>}
            <TextField
              data-inspection-cell
              data-batch-cell={row.key}
              data-measurement-key={row.key}
              size="sm"
              aria-label={t.valueLabel(row.itemName, row.sampleNo)}
              inputMode={row.dataTypeCode === DATA_TYPES.numeric ? 'decimal' : 'text'}
              value={draft.value}
              className={targetKey === row.key && !isLocked ? 'is-pad-target' : undefined}
              disabled={isLocked}
              data-pad-key={onValueFocus === undefined ? undefined : row.key}
              onFocus={onValueFocus === undefined ? undefined : () => onValueFocus(row.key)}
              error={isValueInvalid(row, draft) ? tMeasure.valueInvalid : undefined}
              onChange={(event) => {
                const text = event.target.value;
                if (onPasteDrafts === undefined || batch.selected.size < 2) {
                  onValueChange(row.key, text);
                  return;
                }
                const next = { ...drafts };
                for (const target of rows)
                  if (batch.selected.has(target.key))
                    next[target.key] = withMeasuredValue(
                      target,
                      next[target.key] ?? EMPTY_MEASUREMENT_DRAFT,
                      text,
                    );
                onPasteDrafts(next);
              }}
            />
            {isOutOfSpec(row) && (
              <Chip variant="status" size="sm" status="error">
                {tMeasure.outOfSpec}
              </Chip>
            )}
          </span>
        );
      },
    },
    {
      key: 'judgment',
      header: t.columns.judgment,
      align: 'center',
      width: '18%',
      render: (row) => {
        const draft = drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT;
        if (standsAutomatically(row) && draft.judgment === '') {
          return (
            <Chip variant="status" size="sm" status="idle">
              {t.autoJudgment}
            </Chip>
          );
        }
        return (
          <span className="pqc-web-judgment-cell">
            <span
              className="pqc-web-judgment-buttons"
              role="group"
              aria-label={t.judgmentLabel(row.itemName, row.sampleNo)}
            >
              {judgmentOptions.map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  size="sm"
                  variant={draft.judgment === option.value ? 'filled' : 'outlined'}
                  data-judgment={option.value}
                  aria-pressed={draft.judgment === option.value}
                  disabled={isLocked}
                  onClick={() =>
                    onJudgmentChange(row.key, draft.judgment === option.value ? '' : option.value)
                  }
                >
                  {t.judgmentShort[option.value] ?? option.label}
                </Button>
              ))}
            </span>
            {judgmentOptions.length === 0 && (
              <span className="field-note">{tMeasure.judgmentUnavailable}</span>
            )}
            {!isKnownCode(judgmentOptions, draft.judgment) && (
              <span className="field-note">{tMeasure.judgmentUnknown(draft.judgment)}</span>
            )}
            {lacksLimits(row) && (
              <span className="field-note">{tMeasure.autoJudgmentNoLimits}</span>
            )}
          </span>
        );
      },
    },
  ];

  return (
    <section
      {...batch.bind}
      className={inStep ? 'pqc-web-step-items' : 'pqc-web-section'}
      aria-label={t.heading}
      onPaste={
        onPasteDrafts === undefined
          ? undefined
          : (event) => {
              const edits = inspectionPasteOf(event, 'input[data-inspection-cell]');
              if (edits === null) return;
              const next = edits.reduce((value, { input, text }) => {
                const key = input.dataset.measurementKey!;
                return {
                  ...value,
                  [key]: withMeasuredValue(
                    rows.find((row) => row.key === key),
                    value[key] ?? EMPTY_MEASUREMENT_DRAFT,
                    text,
                  ),
                };
              }, drafts);
              onPasteDrafts(next);
            }
      }
      onKeyDown={(event) => {
        if (!event.defaultPrevented) navigateInspectionGrid(event);
      }}
    >
      <div className="pqc-web-section-head">
        <h3>{t.heading}</h3>
        {rows.length > 0 && (
          <span className="pqc-web-section-meta">
            {t.progress(judgedCount(rows, drafts), rows.length)}
          </span>
        )}
      </div>
      <div className="pqc-web-table-box">
        <Table
          caption={<span className="visually-hidden">{t.heading}</span>}
          density="compact"
          columns={columns}
          rows={visibleRows ?? rows}
          getRowId={(row) => row.key}
          empty={<p className="field-note">{isLoading ? tMeasure.loading : tMeasure.noItems}</p>}
        />
      </div>
      {footer !== null && <div className="inspection-step-footer">{footer}</div>}
    </section>
  );
};
