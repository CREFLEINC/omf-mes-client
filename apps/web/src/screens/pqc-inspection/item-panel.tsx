import { Button, Chip, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { PlanVersionView } from './queries';
import { useId } from 'react';

import { lacksLimits } from './auto-judgment';
import { isKnownCode, type CodeOption } from './code-options';
import {
  DATA_TYPES,
  EMPTY_MEASUREMENT_DRAFT,
  isValueInvalid,
  judgedCount,
  type MeasurementDraft,
  type MeasurementDrafts,
} from './measurement-draft';
import { isOutOfSpec, type MeasurementRow, type SpecRange } from './measurement-rows';

const t = messages.pqcInspection.measurements;
const tDetail = messages.pqcInspection.detail;

export interface ItemPanelProps {
  inspectionPlanVersionId: number;
  planVersion: PlanVersionView | null;
  rows: MeasurementRow[];
  drafts: MeasurementDrafts;
  onValueChange: (key: string, value: string) => void;
  onValuePick: (key: string, label: string) => void;
  onJudgmentChange: (key: string, judgment: string) => void;
  judgmentOptions: CodeOption[];
  uomCodeOf: (uomId: number | null) => string | null;
  isLoading: boolean;
  isLocked: boolean;
  hideEmptyNote?: boolean;
}

export const ItemPanel = ({
  inspectionPlanVersionId,
  planVersion,
  rows,
  drafts,
  onValueChange,
  onValuePick,
  onJudgmentChange,
  judgmentOptions,
  uomCodeOf,
  isLoading,
  isLocked,
  hideEmptyNote = false,
}: ItemPanelProps) => (
  <section className="pane pqc-item-panel" aria-label={t.heading}>
    <h2 className="field-label">{t.heading}</h2>

    {planVersion !== null && (
      <p className="field-note">
        {tDetail.planLabel(planVersion.planCode, planVersion.planVersion)}
      </p>
    )}
    {planVersion?.samplingRatio != null && (
      <p className="field-note">{tDetail.sample(planVersion.samplingRatio)}</p>
    )}
    {planVersion?.samplingQty != null && (
      <p className="field-note">{tDetail.sampleQty(planVersion.samplingQty)}</p>
    )}

    <p className="field-note">{t.progress(judgedCount(rows, drafts), rows.length)}</p>

    <div className="pop-inspect-scroll">
      {rows.length === 0 ? (
        !hideEmptyNote && <p className="field-note">{isLoading ? t.loading : t.noItems}</p>
      ) : (
        <ol className="pop-item-list">
          {rows.map((row) => (
            <ItemRow
              key={row.key}
              row={row}
              draft={drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT}
              onValueChange={onValueChange}
              onValuePick={onValuePick}
              onJudgmentChange={onJudgmentChange}
              judgmentOptions={judgmentOptions}
              uomCodeOf={uomCodeOf}
              isLocked={isLocked}
            />
          ))}
        </ol>
      )}
    </div>
  </section>
);

interface ItemRowProps {
  row: MeasurementRow;
  draft: MeasurementDraft;
  onValueChange: (key: string, value: string) => void;
  onValuePick: (key: string, label: string) => void;
  onJudgmentChange: (key: string, judgment: string) => void;
  judgmentOptions: CodeOption[];
  uomCodeOf: (uomId: number | null) => string | null;
  isLocked: boolean;
}

const ItemRow = ({
  row,
  draft,
  onValueChange,
  onValuePick,
  onJudgmentChange,
  judgmentOptions,
  uomCodeOf,
  isLocked,
}: ItemRowProps) => {
  const judgmentId = useId();
  const outOfSpec = isOutOfSpec(row);
  const specText = describeSpec(row.spec, uomCodeOf(row.spec.uomId));

  return (
    <li className="pop-item">
      <p className="field-label">
        {row.displayNo}. {row.itemName}
        {row.required && ` (${t.requiredMark})`}
      </p>

      {specText !== null && (
        <p className="field-note">
          {t.columns.spec} {specText}
        </p>
      )}
      <p className="field-note">
        {t.columns.sample} {t.sampleOf(row.sampleNo, row.sampleCount)}
      </p>

      <div className="form-grid">
        {row.dataTypeCode === DATA_TYPES.boolean ? (
          <div className="field-cell" aria-hidden="true" />
        ) : (
          <TextField
            size="xl"
            label={t.columns.value}
            inputMode={row.dataTypeCode === DATA_TYPES.numeric ? 'decimal' : 'text'}
            value={draft.value}

            error={isValueInvalid(row, draft) ? t.valueInvalid : undefined}
            disabled={isLocked}
            onClick={
              row.dataTypeCode === DATA_TYPES.numeric
                ? () =>
                    onValuePick(
                      row.key,
                      row.sampleCount > 1
                        ? `${row.itemName} ${t.sampleOf(row.sampleNo, row.sampleCount)} ${t.columns.value}`
                        : `${row.itemName} ${t.columns.value}`,
                    )
                : undefined
            }
            onChange={(event) => onValueChange(row.key, event.target.value)}
          />
        )}

        <div className="field-cell">
          <span className="field-label" id={judgmentId}>
            {t.columns.judgment}
          </span>
          <div className="pqc-judgment-buttons" role="group" aria-labelledby={judgmentId}>
            {judgmentOptions.map((option) => (
              <Button
                key={option.value}
                type="button"
                size="xl"
                variant={draft.judgment === option.value ? 'filled' : 'outlined'}
                aria-pressed={draft.judgment === option.value}
                disabled={isLocked}
                onClick={() =>
                  onJudgmentChange(row.key, draft.judgment === option.value ? '' : option.value)
                }
              >
                {option.label}
              </Button>
            ))}
          </div>
          {judgmentOptions.length === 0 && <p className="field-note">{t.judgmentUnavailable}</p>}
          {!isKnownCode(judgmentOptions, draft.judgment) && (
            <p className="field-note">{t.judgmentUnknown(draft.judgment)}</p>
          )}
          {lacksLimits(row) && <p className="field-note">{t.autoJudgmentNoLimits}</p>}
        </div>
      </div>

      {outOfSpec && (
        <Chip variant="status" size="md" status="error">
          {t.outOfSpec}
        </Chip>
      )}
    </li>
  );
};

const describeSpec = (spec: SpecRange, uomCode: string | null): string | null => {
  const parts: string[] = [];

  if (spec.target !== null) parts.push(t.target(spec.target));

  if (spec.lower !== null && spec.upper !== null) parts.push(t.range(spec.lower, spec.upper));
  else if (spec.lower !== null) parts.push(t.atLeast(spec.lower));
  else if (spec.upper !== null) parts.push(t.atMost(spec.upper));

  if (parts.length === 0) return null;

  return uomCode === null ? parts.join(' · ') : `${parts.join(' · ')} ${uomCode}`;
};
