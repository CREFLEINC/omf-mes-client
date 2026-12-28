import { messages } from '@omf-mes/i18n';

import { navigateInspectionGrid } from '../../patterns/inspection-grid-navigation';
import { PuChip, PuInput, PuNote, PuScrollList, puCx } from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';
import { QueueLoadErrorBanner } from '../oqc-inspection/load-error-banner';
import type { ShipmentMeasurements } from '../oqc-inspection/shipment-measurements';
import { useUomLookup } from '../oqc-inspection/uom-lookup';
import { ITEM_JUDGMENTS, lacksLimits, standsAutomatically } from '../pqc-inspection/auto-judgment';
import { isKnownCode } from '../pqc-inspection/code-options';
import {
  DATA_TYPES,
  EMPTY_MEASUREMENT_DRAFT,
  isValueInvalid,
} from '../pqc-inspection/measurement-draft';
import type { MeasurementRow, SpecRange } from '../pqc-inspection/measurement-rows';
import { describeSpec } from '../pqc-panel/web-item-table';

const t = messages.pqcInspectionRegister.web.items;
const measure = messages.pqcInspection.measurements;

export const PopSpecText = ({ spec, unit }: { spec: SpecRange; unit: string | null }) => {
  if (spec.target === null && spec.lower === null && spec.upper === null) return '-';

  const text = describeSpec(spec, unit);
  const range =
    spec.target !== null && spec.lower !== null && spec.upper !== null
      ? measure.range(spec.lower, spec.upper)
      : null;

  return (
    <>
      {text}
      {range !== null && !text.startsWith(range) && <small>{range}</small>}
    </>
  );
};

export const itemProgressOf = (form: ShipmentMeasurements): { judged: number; total: number } => {
  const items = form.rows.filter((row) => row.sampleNo === 1);

  return {
    judged: items.filter((item) =>
      form.rows
        .filter((row) => row.inspectionItemSpecId === item.inspectionItemSpecId)
        .every((row) => (form.drafts[row.key]?.judgment ?? '') !== ''),
    ).length,
    total: items.length,
  };
};

export const PopItemTable = ({
  form,
  locked,
  targetKey,
  onValueFocus,
  onValueEnter,
}: {
  form: ShipmentMeasurements;
  locked: boolean;
  targetKey: string | null;
  onValueFocus: (key: string) => void;
  onValueEnter: (key: string) => void;
}) => {
  const uoms = useUomLookup();

  if (!form.hasPlan) return null;
  if (form.loadError !== null) {
    return <QueueLoadErrorBanner error={toApiError(form.loadError)} onRetry={form.retry} />;
  }
  if (form.isLoading) return <PuNote>{measure.loading}</PuNote>;
  if (form.rows.length === 0) {
    return form.xrfPartCount > 0 ? null : <PuNote tone="warn">{measure.noItems}</PuNote>;
  }

  const progress = itemProgressOf(form);
  const isMultiSample = form.rows.some((row) => row.sampleCount > 1);

  return (
    <PuScrollList
      className="table"
      label={t.heading}
      revealKey={targetKey}
      heading={<span className="oqc-total">{t.progress(progress.judged, progress.total)}</span>}
    >
      <table
        className="pu-table lg oqc-items"
        aria-label={t.heading}
        onKeyDown={navigateInspectionGrid}
      >
        <colgroup>
          <col className="oqc-col-no" />
          <col />
          <col className="oqc-col-spec" />
          <col className="oqc-col-value" />
          <col className="oqc-col-judge" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{t.columns.no}</th>
            <th scope="col">{t.columns.item}</th>
            <th scope="col">{t.columns.spec}</th>
            <th scope="col">{t.columns.value}</th>
            <th scope="col">{t.columns.judgment}</th>
          </tr>
        </thead>
        <tbody>
          {form.rows.map((row) => (
            <ItemRow
              key={row.key}
              row={row}
              form={form}
              unit={uoms.codeOf(row.spec.uomId ?? undefined)}
              locked={locked}
              isTarget={targetKey === row.key}
              showSample={isMultiSample}
              onValueFocus={onValueFocus}
              onValueEnter={onValueEnter}
            />
          ))}
        </tbody>
      </table>
    </PuScrollList>
  );
};

const ItemRow = ({
  row,
  form,
  unit,
  locked,
  isTarget,
  showSample,
  onValueFocus,
  onValueEnter,
}: {
  row: MeasurementRow;
  form: ShipmentMeasurements;
  unit: string | null;
  locked: boolean;
  isTarget: boolean;
  showSample: boolean;
  onValueFocus: (key: string) => void;
  onValueEnter: (key: string) => void;
}) => {
  const draft = form.drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT;
  const isInvalid = isValueInvalid(row, draft);

  return (
    <tr data-scroll-row={row.key}>
      <td className="mid">{row.displayNo}</td>
      <td className="oqc-wrap">
        {row.itemName}
        {row.required && (
          <>
            {'\u00a0'}
            <span className="req" role="img" aria-label={measure.requiredMark}>
              *
            </span>
          </>
        )}
      </td>
      <td className="mid oqc-wrap">
        <PopSpecText spec={row.spec} unit={unit} />
      </td>
      <td className="oqc-value">
        {row.dataTypeCode !== DATA_TYPES.boolean && (
          <span>
            {showSample && <small>{t.sampleTag(row.sampleNo)}</small>}
            <PuInput
              data-inspection-cell
              data-pad-key={row.key}
              aria-label={t.valueLabel(row.itemName, row.sampleNo)}
              title={isInvalid ? measure.valueInvalid : undefined}
              autoComplete="off"
              inputMode={row.dataTypeCode === DATA_TYPES.numeric ? 'decimal' : 'text'}
              numeric={row.dataTypeCode === DATA_TYPES.numeric}
              value={draft.value}
              disabled={locked}
              target={isTarget}
              need={isInvalid}
              onFocus={() => {
                onValueFocus(row.key);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                event.stopPropagation();
                onValueEnter(row.key);
              }}
              onChange={(event) => {
                form.changeValue(row.key, event.target.value);
              }}
            />
          </span>
        )}
      </td>
      <td className="mid oqc-wrap">
        {isInvalid ? (
          <span className="oqc-invalid">{measure.valueInvalid}</span>
        ) : standsAutomatically(row) && draft.judgment === '' ? (
          <PuChip>{t.autoJudgment}</PuChip>
        ) : (
          <>
            <span
              className="oqc-okng"
              role="group"
              aria-label={t.judgmentLabel(row.itemName, row.sampleNo)}
            >
              {form.judgmentOptions.map((option) => {
                const isOn = draft.judgment === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    className={puCx(
                      'pu-judge',
                      option.value === ITEM_JUDGMENTS.accepted && 'j-ok',
                      option.value === ITEM_JUDGMENTS.rejected && 'j-ng',
                      isOn && 'is-on',
                    )}
                    aria-pressed={isOn}
                    disabled={locked}
                    onClick={() => {
                      form.changeJudgment(row.key, isOn ? '' : option.value);
                    }}
                  >
                    {t.judgmentShort[option.value] ?? option.label}
                  </button>
                );
              })}
            </span>
            {form.judgmentOptions.length === 0 && <small>{measure.judgmentUnavailable}</small>}
            {!isKnownCode(form.judgmentOptions, draft.judgment) && (
              <small>{measure.judgmentUnknown(draft.judgment)}</small>
            )}
            {lacksLimits(row) && <small>{measure.autoJudgmentNoLimits}</small>}
          </>
        )}
      </td>
    </tr>
  );
};
