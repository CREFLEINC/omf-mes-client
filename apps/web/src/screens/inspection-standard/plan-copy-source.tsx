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

/** 원본 기준 한 쪽 건수 — 목록 끝에 닿으면 다음 쪽을 잇는다. 검색어는 서버로 간다(건수 제한 없이 전체 기준에서 찾는다). */
const SOURCE_PAGE_SIZE = 50;

const planLabel = (plan: InspectionPlan): string =>
  `${plan.inspectionPlanCode} · ${plan.inspectionPlanName}`;

export type PlanCreateMode = 'new' | 'copy';

export interface PlanCopySourceProps {
  mode: PlanCreateMode;
  onModeChange: (mode: PlanCreateMode) => void;
  /** 목록과 같은 공장 범위 — 다른 공장 기준을 원본으로 고르지 않게. */
  plant: PlanListPlant;
  planId: number | null;
  versionId: number | null;
  /** 원본 기준을 고르면 알린다 — 등록 폼을 원본 값으로 채운다. 버전은 목록이 오면 최신으로 따로 알린다. */
  onPickPlan: (plan: InspectionPlan) => void;
  onPickVersion: (version: InspectionPlanVersion) => void;
  disabled?: boolean;
}

/**
 * 「+ 기준」 등록 창 머리 — [새로 만들기 | 기존 기준 복사] 붙임 단추(사용자 지시 2026-12-07). 복사면 원본 기준 · 버전을 고른다.
 * 종전에는 개별 상세의 [복사] 단추가 이 창을 열었다(omf-all-around#255). 고른 버전의 설정 · 항목을 서버가 복사한다.
 */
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
  /* 고른 원본의 이름 — 받은 쪽(다른 검색어)에 없어도 칸에 남긴다. */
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
  /* 최신 버전이 위 — 고르면 최신을 먼저 잡는다. */
  const versions = [...(versionList.data?.items ?? [])].sort(
    (a, b) => b.planVersion - a.planVersion,
  );
  const latest = versions[0];
  /* 원본 기준만 고른 상태면 버전 목록이 오는 대로 최신 버전을 잡는다. */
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
