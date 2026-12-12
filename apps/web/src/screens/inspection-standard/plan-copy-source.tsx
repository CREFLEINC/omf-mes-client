import { messages } from '@omf-mes/i18n';
import { useEffect, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { plantIdQuery } from '../../patterns/master-data-plant';
import { runRequest } from '../../patterns/request';
import { PagedSelect, Select } from '../../patterns/select';
import { Segmented } from '../../patterns/segmented';
import { DEFAULT_PLAN_FILTERS } from './code-options';
import { toListQuery } from './filters';
import { resolveVersionStatus } from './plan-version-status';
import { type PlanListPlant, planKeys, useInspectionPlanVersionList } from './queries';
import type { InspectionPlan, InspectionPlanVersion, SelectOption } from './types';

const t = messages.inspectionStandard;

const SOURCE_PAGE_SIZE = 50;

const planLabel = (plan: InspectionPlan): string =>
  `${plan.inspectionPlanCode} · ${plan.inspectionPlanName}`;

export type PlanCreateMode = 'new' | 'copy';

export interface PlanCopySourceProps {
  mode: PlanCreateMode;
  onModeChange: (mode: PlanCreateMode) => void;
  plant: PlanListPlant;
  planId: number | null;
  versionId: number | null;
  onPickPlan: (plan: InspectionPlan) => void;
  onPickVersion: (version: InspectionPlanVersion) => void;
  disabled?: boolean;
}

export const PlanCopySource = ({
  mode,
  onModeChange,
  plant,
  planId,
  versionId,
  onPickPlan,
  onPickVersion,
  disabled = false,
}: PlanCopySourceProps) => {
  const { client } = useApiClient();
  const [picked, setPicked] = useState<SelectOption | null>(null);
  const fetchPage = async (q: string, page: number) => {
    const data = await runRequest(() =>
      client.GET('/quality/inspection-plans', {
        params: {
          query: {
            ...toListQuery(
              { ...DEFAULT_PLAN_FILTERS, q, includeInactive: true },
              page,
              SOURCE_PAGE_SIZE,
            ),
            ...plantIdQuery(plant.plantId),
          },
        },
      }),
    );
    return {
      options: data.items.map((plan) => ({
        value: String(plan.inspectionPlanId),
        label: planLabel(plan),
        data: plan,
      })),
      total: data.page.total,
    };
  };
  const versionList = useInspectionPlanVersionList(mode === 'copy' ? planId : null);
  const versions = [...(versionList.data?.items ?? [])].sort(
    (a, b) => b.planVersion - a.planVersion,
  );
  const latest = versions[0];
  useEffect(() => {
    if (mode === 'copy' && planId !== null && versionId === null && latest !== undefined) {
      onPickVersion(latest);
    }
  }, [mode, planId, versionId, latest, onPickVersion]);

  return (
    <div className="inspection-standard-copy-source">
      <Segmented
        label={t.detail.createMode}
        options={[
          { value: 'new', label: t.detail.createNew },
          { value: 'copy', label: t.detail.createCopy },
        ]}
        value={mode}
        disabled={disabled}
        onChange={onModeChange}
      />
      {mode === 'copy' && (
        <>
          <PagedSelect
            size="sm"
            aria-label={t.detail.copySourcePlan}
            placeholder={t.detail.copySourcePick}
            className="inspection-standard-copy-source-plan"
            disabled={disabled || plant.isChecking}
            queryKey={[...planKeys.all, 'copy-source', plant.plantId]}
            fetchPage={fetchPage}
            selectedOption={picked}
            value={planId === null ? '' : String(planId)}
            onOptionChange={(option) => {
              const plan = option.data as InspectionPlan | undefined;
              if (plan === undefined) return;
              setPicked({ value: option.value, label: option.label });
              onPickPlan(plan);
            }}
          />
          <Select
            size="sm"
            aria-label={t.detail.copySourceVersion}
            disabled={disabled || planId === null || versions.length === 0}
            options={versions.map((version) => ({
              value: String(version.inspectionPlanVersionId),
              label: `${t.values.version(version.planVersion)} · ${resolveVersionStatus(version.statusCode).label}`,
            }))}
            value={versionId === null ? '' : String(versionId)}
            onChange={(value) => {
              const version = versions.find((row) => String(row.inspectionPlanVersionId) === value);
              if (version !== undefined) onPickVersion(version);
            }}
          />
        </>
      )}
    </div>
  );
};
