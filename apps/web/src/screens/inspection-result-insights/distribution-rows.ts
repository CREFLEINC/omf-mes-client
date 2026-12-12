import type { DefectDistribution } from './queries';
import type { DistributionGroup } from './request-queries';

type Node = DefectDistribution['nodes'][number];

export interface DistributionRow {
  key: string;
  group: string;
  name: string;
  defectCodeId: number;
  processId?: number;
  recordCount: number;
  defectQty: number;
  share: number;
}

const splitProcessLabel = (node: Node): { group: string; name: string } => {
  const prefix = node.processName === undefined ? undefined : `${node.processName} · `;
  if (prefix !== undefined && node.label.startsWith(prefix))
    return { group: node.processName as string, name: node.label.slice(prefix.length) };
  const at = node.label.indexOf(' · ');
  return at < 0
    ? { group: node.processName ?? '', name: node.label }
    : { group: node.label.slice(0, at), name: node.label.slice(at + 3) };
};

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
