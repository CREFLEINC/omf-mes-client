import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { fetchAllPages } from './fetch-all-pages';
import { runRequest } from './request';

type DefectCode = components['schemas']['DefectCode'];
type PlanDefectCode = components['schemas']['InspectionPlanDefectCode'];

/** 상세 불량코드 한 줄 — 고르는 것은 늘 상세다(대분류는 묶음 머리). */
export interface DefectChoice {
  id: number;
  code: string;
  name: string;
}

/** 대분류 하나와 그 아래 상세 코드(코드 순). */
export interface DefectGroup {
  id: number;
  code: string;
  name: string;
  children: DefectChoice[];
}

const byCode = (a: { code: string }, b: { code: string }): number => a.code.localeCompare(b.code);

const sortGroups = (groups: DefectGroup[]): DefectGroup[] => {
  for (const group of groups) group.children.sort(byCode);
  return groups.sort(byCode);
};

/**
 * 불량코드 마스터를 대분류 묶음으로 — 사용 중인 상세만, 상위가 목록에 없으면 그 상세는 뺀다.
 * 자기 자신을 상위로 가리키는 행은 대분류로 본다(품질 코드 관리 화면과 같다).
 */
export const groupDefectCodes = (codes: readonly DefectCode[]): DefectGroup[] => {
  const parents = new Map<number, DefectGroup>();
  for (const code of codes) {
    const parentId = code.parentDefectCodeId;
    if (parentId === null || parentId === undefined || parentId === code.defectCodeId) {
      parents.set(code.defectCodeId, {
        id: code.defectCodeId,
        code: code.defectCode,
        name: code.defectName,
        children: [],
      });
    }
  }
  for (const code of codes) {
    const parentId = code.parentDefectCodeId;
    if (parentId === null || parentId === undefined || parentId === code.defectCodeId) continue;
    if (!code.isActive) continue;
    parents.get(parentId)?.children.push({
      id: code.defectCodeId,
      code: code.defectCode,
      name: code.defectName,
    });
  }
  return sortGroups([...parents.values()].filter((group) => group.children.length > 0));
};

/**
 * 검사 기준의 불량코드 목록을 대분류 묶음으로(서버 #1278). `activeOnly` 면 사용 중지된 코드를 뺀다 —
 * 결과 입력은 사용 중인 것만 고른다.
 */
export const groupPlanDefectCodes = (
  codes: readonly PlanDefectCode[],
  activeOnly: boolean,
): DefectGroup[] => {
  const groups = new Map<number, DefectGroup>();
  for (const code of codes) {
    if (activeOnly && !code.isActive) continue;
    let group = groups.get(code.parentDefectCodeId);
    if (group === undefined) {
      group = {
        id: code.parentDefectCodeId,
        code: code.parentDefectCode,
        name: code.parentDefectName,
        children: [],
      };
      groups.set(code.parentDefectCodeId, group);
    }
    group.children.push({ id: code.defectCodeId, code: code.defectCode, name: code.defectName });
  }
  return sortGroups([...groups.values()]);
};

/** 사용 중인 불량코드 전체 — 품질 코드 관리가 고치면 같은 머리(`defect-codes`)로 다시 읽힌다. */
export const activeDefectCodesKey = ['defect-codes', 'all-active'] as const;

/** 사용 중인 불량코드 마스터를 끝까지 받아 대분류 묶음으로 — 검사 기준 고르기 · 목록 없는 기준의 결과 입력. */
export const useActiveDefectGroups = (enabled = true) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: activeDefectCodesKey,
    enabled,
    queryFn: () =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/defect-codes', { params: { query: { page, size } } }),
        ),
      ),
    select: (data) => groupDefectCodes(data.items),
  });
};

/** 묶음을 상세 코드 한 줄 목록으로 — 선택지 · 이름 찾기. */
export const flattenGroups = (
  groups: readonly DefectGroup[],
): (DefectChoice & { group: DefectGroup })[] =>
  groups.flatMap((group) => group.children.map((child) => ({ ...child, group })));
