import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';

import { Segmented } from '../../patterns/segmented';
import { Select } from '../../patterns/select';
import { DEFAULT_PLAN_FILTERS } from './code-options';
import { resolveVersionStatus } from './plan-version-status';
import { type PlanListPlant, useInspectionPlanList, useInspectionPlanVersionList } from './queries';
import type { InspectionPlan, InspectionPlanVersion } from './types';

const t = messages.inspectionStandard;

/** 원본 기준 목록 한 번에 받을 건수 — 선택 칸이 검색으로 거른다. */
const SOURCE_PAGE_SIZE = 100;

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
  const plans = useInspectionPlanList(
    { ...DEFAULT_PLAN_FILTERS, includeInactive: true },
    1,
    SOURCE_PAGE_SIZE,
    plant,
  );
  const versionList = useInspectionPlanVersionList(mode === 'copy' ? planId : null);
  /* 최신 버전이 위 — 고르면 최신을 먼저 잡는다. */
  const versions = [...(versionList.data?.items ?? [])].sort(
    (a, b) => b.planVersion - a.planVersion,
  );
  const planRows = plans.data?.items ?? [];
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
          <Select
            size="sm"
            aria-label={t.detail.copySourcePlan}
            placeholder={t.detail.copySourcePick}
            className="inspection-standard-copy-source-plan"
            disabled={disabled}
            options={planRows.map((plan) => ({
              value: String(plan.inspectionPlanId),
              label: `${plan.inspectionPlanCode} · ${plan.inspectionPlanName}`,
            }))}
            value={planId === null ? '' : String(planId)}
            onChange={(value) => {
              const plan = planRows.find((row) => String(row.inspectionPlanId) === value);
              if (plan !== undefined) onPickPlan(plan);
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
