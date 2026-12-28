import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { fetchAllPages } from './fetch-all-pages';
import { runRequest } from './request';

type DefectCode = components['schemas']['DefectCode'];
type PlanDefectCode = components['schemas']['InspectionPlanDefectCode'];

export interface DefectChoice {
  id: number;
  code: string;
  name: string;
}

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

export const activeDefectCodesKey = ['defect-codes', 'all-active'] as const;

export const useActiveDefectGroups = (enabled = true) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: activeDefectCodesKey,
    enabled,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/defect-codes', { params: { query: { page, size } }, signal }),
        ),
      ),
    select: (data) => groupDefectCodes(data.items),
  });
};

export const flattenGroups = (
  groups: readonly DefectGroup[],
): (DefectChoice & { group: DefectGroup })[] =>
  groups.flatMap((group) => group.children.map((child) => ({ ...child, group })));
