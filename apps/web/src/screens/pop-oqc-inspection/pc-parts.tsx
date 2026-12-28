import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { PcButton, PcChoices, PcSelect } from '../../patterns/pop-pc';
import { JUDGMENT_CHANGE_REASON_MAX } from '../oqc-inspection/judgment-change';
import type { ShipmentMeasurements } from '../oqc-inspection/shipment-measurements';
import type { MeasurementDrafts } from '../pqc-inspection/measurement-draft';
import { PopPlanDialog, usePlanView } from './request-summary';
import { PopPlanItems } from './shipment-tables';
import type { PopChangeReason, PopReasonPick } from './work-parts';

const t = messages.popOqcInspection;
const tChange = messages.oqcInspection.result.judgmentChange;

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

export const PcChangeReason = ({
  reason,
  isLocked,
}: {
  reason: PopChangeReason | null;
  isLocked: boolean;
}) =>
  reason === null ? null : (
    <label className="psi-cell">
      <span>
        {tChange.reason}
        <span className="psi-bad" aria-hidden>
          {' *'}
        </span>
      </span>
      <input
        className="psi-input"
        aria-label={tChange.reason}
        aria-required
        autoComplete="off"
        placeholder={tChange.reasonPlaceholder}
        maxLength={JUDGMENT_CHANGE_REASON_MAX}
        value={reason.value}
        disabled={isLocked}
        onChange={(event) => {
          reason.onChange(event.target.value);
        }}
      />
    </label>
  );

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
