import type { DefectDistribution } from './queries';
import type { DistributionGroup } from './request-queries';

type Node = DefectDistribution['nodes'][number];

/** 불량 분포 목록 한 줄 — 서버 노드를 「대분류(또는 공정) · 불량코드」 한 줄로 편 것. */
export interface DistributionRow {
  /** 줄 열쇠 — 공정으로 묶으면 같은 불량코드가 공정마다 한 줄이라 공정 번호를 함께 쓴다. */
  key: string;
  /** 첫 칸 — 불량코드로 묶으면 대분류, 공정으로 묶으면 공정 이름. */
  group: string;
  /** 둘째 칸 — 불량코드 이름. 대분류에 곧바로 달린 기록이면 빈 글. */
  name: string;
  defectCodeId: number;
  /** 공정으로 묶은 줄의 공정 — 기록을 그 공정으로 좁힐 때 쓴다(서버 #1314). */
  processId?: number;
  recordCount: number;
  defectQty: number;
  /** 이 목록 안의 비중(%) — 수량 기준. */
  share: number;
}

/**
 * 공정으로 묶은 노드 → 공정 이름 · 불량 이름. 이름표는 「공정명 · 불량명」이고 공정 이름은 따로도 온다(서버 #1314) —
 * 공정 이름에 가운뎃점이 들어 있어도 어긋나지 않게 그 길이만큼 떼어 낸다. 공정 이름이 안 오면 첫 가운뎃점에서 나눈다.
 */
const splitProcessLabel = (node: Node): { group: string; name: string } => {
  const prefix = node.processName === undefined ? undefined : `${node.processName} · `;
  if (prefix !== undefined && node.label.startsWith(prefix))
    return { group: node.processName as string, name: node.label.slice(prefix.length) };
  const at = node.label.indexOf(' · ');
  return at < 0
    ? { group: node.processName ?? '', name: node.label }
    : { group: node.label.slice(0, at), name: node.label.slice(at + 3) };
};

/**
 * 서버 분포 → 목록 줄. 수량 많은 순.
 *
 * 불량코드로 묶으면 서버는 대분류 합계 줄과 상세 줄을 함께 낸다 — 그대로 그리면 같은 수가 두 줄로 보인다
 * (「외관 —」 · 「외관 스크래치」, 사용자 2026-12-09 개선안). 상세 줄만 남기고, 대분류에 곧바로 달린 기록(합계에서 상세를 뺀 나머지)이
 * 있을 때만 대분류 줄을 한 줄 둔다. 비중은 남긴 줄의 수량으로 다시 센다.
 */
export const toDistributionRows = (
  nodes: readonly Node[],
  group: DistributionGroup,
): DistributionRow[] => {
  const drafts: Omit<DistributionRow, 'share'>[] = [];
  if (group === 'defectCode') {
    const parents = nodes.filter((node) => node.parentDefectCodeId === undefined);
    const parentLabels = new Map(parents.map((node) => [node.defectCodeId, node.label]));
    const children = nodes.filter((node) => node.parentDefectCodeId !== undefined);
    for (const child of children)
      drafts.push({
        key: String(child.defectCodeId),
        group: parentLabels.get(child.parentDefectCodeId as number) ?? '',
        name: child.label,
        defectCodeId: child.defectCodeId,
        recordCount: child.recordCount,
        defectQty: child.defectQty,
      });
    for (const parent of parents) {
      const own = children.filter((child) => child.parentDefectCodeId === parent.defectCodeId);
      const recordCount = parent.recordCount - own.reduce((sum, c) => sum + c.recordCount, 0);
      const defectQty = parent.defectQty - own.reduce((sum, c) => sum + c.defectQty, 0);
      if (recordCount <= 0) continue;
      drafts.push({
        key: String(parent.defectCodeId),
        group: parent.label,
        name: '',
        defectCodeId: parent.defectCodeId,
        recordCount,
        defectQty,
      });
    }
  } else {
    for (const node of nodes) {
      const parts = splitProcessLabel(node);
      drafts.push({
        key: `${String(node.processId ?? parts.group)}|${String(node.defectCodeId)}`,
        ...parts,
        defectCodeId: node.defectCodeId,
        ...(node.processId === undefined ? {} : { processId: node.processId }),
        recordCount: node.recordCount,
        defectQty: node.defectQty,
      });
    }
  }
  const total = drafts.reduce((sum, row) => sum + row.defectQty, 0);
  return drafts
    .map((row) => ({ ...row, share: total > 0 ? (row.defectQty / total) * 100 : 0 }))
    .sort((a, b) => b.defectQty - a.defectQty || a.key.localeCompare(b.key));
};
