import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { navigateInspectionGrid } from '../../patterns/inspection-grid-navigation';
import {
  PcButton,
  PcChoices,
  PcGrid,
  PcLoadFailed,
  PcSection,
  PcSelect,
  pcMidColumn,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import { puCx } from '../../patterns/pop-uniform';
import type { ShipmentMeasurements } from '../oqc-inspection/shipment-measurements';
import { useUomLookup } from '../oqc-inspection/uom-lookup';
import { ITEM_JUDGMENTS, lacksLimits, standsAutomatically } from '../pqc-inspection/auto-judgment';
import { isKnownCode } from '../pqc-inspection/code-options';
import {
  DATA_TYPES,
  EMPTY_MEASUREMENT_DRAFT,
  isValueInvalid,
  type MeasurementDrafts,
} from '../pqc-inspection/measurement-draft';
import type { MeasurementRow } from '../pqc-inspection/measurement-rows';
import { describeSpec } from '../pqc-panel/web-item-table';
import { itemProgressOf } from './item-table';
import { PopPlanDialog, usePlanView } from './request-summary';
import { PopPlanItems } from './shipment-tables';
import type { PopReasonPick } from './work-parts';

const t = messages.popOqcInspection;
const items = messages.pqcInspectionRegister.web.items;
const measure = messages.pqcInspection.measurements;

const ITEM_FIT_MAX = 240;

export const JUDGMENT_CLASS: Readonly<Record<string, string>> = {
  REJECTED: 'psi-bad',
  HELD: 'psi-warn',
};

export const hasDraftEntry = (drafts: MeasurementDrafts): boolean =>
  Object.values(drafts).some((draft) => draft.value.trim() !== '' || draft.judgment !== '');

export interface PcFact {
  label: string;
  value: ReactNode;
  title?: string;
}

export const PcFacts = ({ label, facts }: { label: string; facts: readonly PcFact[] }) => (
  <dl className="oqc-pc-facts" aria-label={label}>
    {facts.map((fact) => (
      <div key={fact.label}>
        <dt>{fact.label}</dt>
        <dd title={fact.title ?? (typeof fact.value === 'string' ? fact.value : undefined)}>
          {fact.value}
        </dd>
      </div>
    ))}
  </dl>
);

export const PcPanelFacts = ({ label, facts }: { label: string; facts: readonly PcFact[] }) => (
  <dl className="psi-facts" aria-label={label}>
    {facts.flatMap((fact) => [
      <dt key={`${fact.label}-dt`}>{fact.label}</dt>,
      <dd key={`${fact.label}-dd`}>{fact.value}</dd>,
    ])}
  </dl>
);

export const PcPlanButton = ({
  inspectionRequestId,
  inspectionTypeCode,
  planId,
  form,
}: {
  inspectionRequestId: number;
  inspectionTypeCode: string;
  planId: number | null;
  form?: ShipmentMeasurements;
}) => {
  const [isOpen, setOpen] = useState(false);
  const plan = usePlanView(inspectionRequestId, planId);

  if (!plan.canView) return <span className="psi-note">{t.detail.noPlanVersion}</span>;

  return (
    <>
      <PcButton
        onClick={() => {
          setOpen(true);
        }}
      >
        {t.detail.viewPlan}
      </PcButton>
      {isOpen && (
        <PopPlanDialog
          inspectionTypeCode={inspectionTypeCode}
          planId={planId}
          planLabel={plan.label}
          guides={plan.guides}
          items={form === undefined ? undefined : <PopPlanItems form={form} />}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
};

export const PcJudgment = <Code extends string>({
  label,
  codes,
  nameOf,
  value,
  isLocked,
  reason,
  onChange,
}: {
  label: string;
  codes: readonly Code[];
  nameOf: (code: Code) => string;
  value: Code | null;
  isLocked: boolean;
  reason: PopReasonPick | null;
  onChange: (code: Code) => void;
}) => (
  <>
    <div className="psi-cell">
      {label}
      <PcChoices<Code | ''>
        label={label}
        value={value ?? ''}
        options={codes.map((code) => ({ value: code, text: nameOf(code) }))}
        isLocked={isLocked}
        onChange={(code) => {
          if (code !== '') onChange(code);
        }}
      />
    </div>
    {reason === null ? null : (
      <PcSelect
        label={reason.label}
        value={reason.value ?? ''}
        options={[
          { value: '', text: reason.placeholder },
          ...(reason.options ?? []).map((each) => ({ value: each.value, text: each.label })),
        ]}
        isWide
        isLocked={isLocked || reason.options === undefined}
        onChange={(code) => {
          if (code !== '') reason.onChange(code);
        }}
      />
    )}
  </>
);

const OkNg = ({
  row,
  form,
  isLocked,
}: {
  row: MeasurementRow;
  form: ShipmentMeasurements;
  isLocked: boolean;
}) => {
  const draft = form.drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT;

  if (isValueInvalid(row, draft)) return <span className="psi-bad">{measure.valueInvalid}</span>;
  if (standsAutomatically(row) && draft.judgment === '') return items.autoJudgment;
  if (form.judgmentOptions.length === 0) return measure.judgmentUnavailable;
  if (!isKnownCode(form.judgmentOptions, draft.judgment))
    return measure.judgmentUnknown(draft.judgment);

  return (
    <div
      className="psi-choices oqc-pc-okng"
      role="group"
      aria-label={items.judgmentLabel(row.itemName, row.sampleNo)}
      title={lacksLimits(row) ? measure.autoJudgmentNoLimits : undefined}
    >
      {form.judgmentOptions.map((option) => {
        const isOn = draft.judgment === option.value;

        return (
          <button
            key={option.value}
            type="button"
            className={puCx(option.value === ITEM_JUDGMENTS.rejected && 'is-ng')}
            aria-pressed={isOn}
            disabled={isLocked}
            onClick={() => {
              form.changeJudgment(row.key, isOn ? '' : option.value);
            }}
          >
            {items.judgmentShort[option.value] ?? option.label}
          </button>
        );
      })}
    </div>
  );
};

const ValueInput = ({
  row,
  form,
  isLocked,
}: {
  row: MeasurementRow;
  form: ShipmentMeasurements;
  isLocked: boolean;
}) => {
  const draft = form.drafts[row.key] ?? EMPTY_MEASUREMENT_DRAFT;
  const isInvalid = isValueInvalid(row, draft);
  const isNumeric = row.dataTypeCode === DATA_TYPES.numeric;

  return (
    <input
      type="text"
      data-inspection-cell
      className={puCx('psi-input psi-qty oqc-pc-value', !isNumeric && 'is-text')}
      aria-label={items.valueLabel(row.itemName, row.sampleNo)}
      aria-invalid={isInvalid || undefined}
      title={isInvalid ? measure.valueInvalid : undefined}
      autoComplete="off"
      inputMode={isNumeric ? 'decimal' : 'text'}
      value={draft.value}
      disabled={isLocked}
      onFocus={(event) => {
        event.target.select();
      }}
      onChange={(event) => {
        form.changeValue(row.key, event.target.value);
      }}
    />
  );
};

export const PcItemGrid = ({
  form,
  isLocked,
}: {
  form: ShipmentMeasurements;
  isLocked: boolean;
}) => {
  const uoms = useUomLookup();
  const isMultiSample = form.rows.some((row) => row.sampleCount > 1);
  const specOf = (row: MeasurementRow): string =>
    describeSpec(row.spec, uoms.codeOf(row.spec.uomId ?? undefined));

  const columns: PcColumn<MeasurementRow>[] = [
    pcMidColumn('no', items.columns.no, 44, (row) => row.displayNo),
    {
      key: 'item',
      header: items.columns.item,
      fitMax: ITEM_FIT_MAX,
      title: (row) => row.itemName,
      render: (row) =>
        row.required ? (
          <>
            {row.itemName}{' '}
            <span className="psi-bad" role="img" aria-label={measure.requiredMark}>
              *
            </span>
          </>
        ) : (
          row.itemName
        ),
    },
    {
      ...pcMidColumn<MeasurementRow>('spec', items.columns.spec, 160, specOf),
      title: (row) =>
        row.spec.lower !== null && row.spec.upper !== null
          ? measure.range(row.spec.lower, row.spec.upper)
          : specOf(row),
    },
    ...(isMultiSample
      ? [
          pcMidColumn<MeasurementRow>('sample', measure.columns.sample, 56, (row) =>
            items.sampleTag(row.sampleNo),
          ),
        ]
      : []),
    pcMidColumn('value', items.columns.value, 140, (row) =>
      row.dataTypeCode === DATA_TYPES.boolean ? null : (
        <ValueInput row={row} form={form} isLocked={isLocked} />
      ),
    ),
    pcMidColumn('judgment', items.columns.judgment, 120, (row) => (
      <OkNg row={row} form={form} isLocked={isLocked} />
    )),
  ];

  return (
    <div
      className="oqc-pc-items"
      role="group"
      aria-label={items.heading}
      onKeyDown={navigateInspectionGrid}
    >
      <PcGrid
        label={items.heading}
        storageKey="omf-mes:pop-pc:columns:oqc-items"
        columns={columns}
        rows={form.rows}
        rowKey={(row) => row.key}
        rowClass={() => 'is-fixed'}
        isLoading={form.isLoading}
        empty={
          !form.hasPlan ? (
            messages.oqcInspection.shipment.drawer.noPlan
          ) : form.loadError !== null ? (
            <PcLoadFailed title={t.pc.itemsFailed} retryLabel={t.pc.retry} onRetry={form.retry} />
          ) : form.xrfPartCount > 0 ? (
            messages.partsIqcInspection.xrf.onWeb(form.xrfPartCount)
          ) : (
            measure.noItems
          )
        }
      />
    </div>
  );
};

export const PcItemSection = ({
  form,
  isLocked,
  head,
}: {
  form: ShipmentMeasurements;
  isLocked: boolean;
  head?: ReactNode;
}) => {
  const progress = itemProgressOf(form);

  return (
    <PcSection
      title={items.heading}
      head={
        <>
          {progress.total === 0 ? null : (
            <span className="psi-note">{items.progress(progress.judged, progress.total)}</span>
          )}
          {head}
        </>
      }
    >
      <PcItemGrid form={form} isLocked={isLocked} />
    </PcSection>
  );
};
