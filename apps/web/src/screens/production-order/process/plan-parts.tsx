import './plan-parts.css';
import type { PartRequirement, PartRequirementPlan } from '@omf-mes/api-client';
import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { plantSeconds } from './line-schedules';
import { needsAttention, partChipOf, suppliedQty } from './part-requirements';
import type { SequenceEntry } from './plan-sequence';
import { formatQty } from './process-model';
import { clockText } from './time-scale';

const t = messages.erpWoPlanning.parts;
const MIN_MACHINE_COLUMNS = 2;

export interface PartPick {
  plan: PartRequirementPlan;
  part: PartRequirement;
}

export interface PlanPartsData {
  plans: readonly PartRequirementPlan[];
  calculatedAt: string | null;
  failed: boolean;
  onRetry: () => void;
  splitBlocked: boolean;
  unsaved: boolean;
  onSplit: (pick: PartPick) => void;
}

export const partRowsOf = (
  entries: readonly SequenceEntry[],
  plans: readonly PartRequirementPlan[],
) =>
  entries.flatMap((entry, index) => {
    const plan = plans.find((item) => item.productionPlanId === entry.planId);
    return (plan?.parts ?? []).map((part) => ({ entry, no: index + 1, plan: plan!, part }));
  });

export const attentionCount = (rows: ReturnType<typeof partRowsOf>): number =>
  rows.filter(({ plan, part }) => needsAttention(plan, part)).length;

export const PlanParts = ({
  entries,
  data,
}: {
  entries: readonly SequenceEntry[];
  data: PlanPartsData;
}) => {
  const reasonId = useId();
  if (data.failed)
    return (
      <p className="erp-wo-sequence-note is-error" role="alert">
        {t.loadFailed}{' '}
        <Button size="sm" variant="text" onClick={data.onRetry}>
          {messages.erpWoPlanning.common.retry}
        </Button>
      </p>
    );
  const rows = partRowsOf(entries, data.plans);
  const machineCounts = Array.from(
    {
      length: Math.max(
        MIN_MACHINE_COLUMNS,
        ...rows.flatMap(({ part }) => part.latestStarts.map((start) => start.lineCount)),
      ),
    },
    (_, index) => index + 1,
  );
  const now = plantSeconds(data.calculatedAt);
  return (
    <div className="erp-wo-parts-scroll">
      {data.unsaved && (
        <span id={reasonId} className="visually-hidden">
          {t.saveFirst}
        </span>
      )}
      <table className="erp-wo-parts-table" aria-label={t.tab}>
        <thead>
          <tr>
            <th scope="col" rowSpan={2} className="is-narrow">
              {t.order}
            </th>
            <th scope="col" rowSpan={2}>
              {t.product}
            </th>
            <th scope="col" rowSpan={2}>
              {t.part}
            </th>
            <th scope="col" rowSpan={2}>
              {t.required}
            </th>
            <th scope="col" rowSpan={2}>
              {t.stock}
            </th>
            <th scope="col" rowSpan={2}>
              {t.planned}
            </th>
            <th scope="col" rowSpan={2}>
              {t.shortage}
            </th>
            <th scope="col" rowSpan={2}>
              {t.neededAt}
            </th>
            <th scope="colgroup" colSpan={machineCounts.length}>
              {t.latestStart}
            </th>
            <th scope="col" rowSpan={2}>
              {t.status}
            </th>
            <th scope="col" rowSpan={2}>
              {t.split}
            </th>
          </tr>
          <tr>
            {machineCounts.map((count) => (
              <th key={count} scope="col">
                {t.machines(count)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ entry, no, plan, part }) => (
            <tr
              key={`${plan.productionPlanId}-${part.itemId}`}
              aria-current={entry.selected || undefined}
            >
              <td data-align="center">{no}</td>
              <td>{entry.code}</td>
              <td>{part.itemCode}</td>
              <td data-align="end">{formatQty(part.requiredQty)}</td>
              <td data-align="end">{formatQty(part.stockQty)}</td>
              <td data-align="end">{formatQty(suppliedQty(part))}</td>
              <td data-align="end" className={part.shortageQty > 0 ? 'is-short' : undefined}>
                {formatQty(part.shortageQty)}
              </td>
              <td data-align="center">{clockText(part.neededAt)}</td>
              {machineCounts.map((count) => {
                const start = part.latestStarts.find((item) => item.lineCount === count);
                const at = plantSeconds(start?.startAt ?? null);
                const isPast = at !== null && now !== null && at < now;
                return (
                  <td key={count} data-align="center" className={isPast ? 'is-short' : undefined}>
                    {clockText(start?.startAt ?? null)}
                    {isPast && ` ${t.past}`}
                  </td>
                );
              })}
              <td data-align="center">
                <span className={`erp-wo-sequence-chip is-${partChipOf(plan, part).tone}`}>
                  {partChipOf(plan, part).text}
                </span>
              </td>
              <td data-align="center">
                {part.shortageQty > 0 && part.unknownReasonCode === null && (
                  <Button
                    size="sm"
                    aria-label={t.splitOf(part.itemCode)}
                    aria-describedby={data.unsaved ? reasonId : undefined}
                    title={data.unsaved ? t.saveFirst : undefined}
                    disabled={data.splitBlocked || data.unsaved}
                    onClick={() => data.onSplit({ plan, part })}
                  >
                    {t.split}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
