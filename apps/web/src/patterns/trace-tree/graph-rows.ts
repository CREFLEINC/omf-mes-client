import type { TraceGraph, TraceGraphEdge, TraceGraphNode, TraceNodeKind } from './types';

export const WIP_LOT_TYPE = 'WIP';

export const BUNDLE_THRESHOLD = 20;
export const BUNDLE_PAGE = 50;
export const FIRST_VIEW_CAP = 200;
const FIRST_VIEW_DEPTH = 2;

export type LineageStage =
  | TraceNodeKind
  | 'SEMI_LOT'
  | 'SEPARATED_LOT'
  | 'SPLIT_ORIGIN'
  | 'SEPARATED_ORIGIN'
  | 'REFILLED_LOT'
  | 'REFILL_SOURCE';

export type LineageMark = 'none' | 'duplicate' | 'cycle';

export interface LineageLine {
  key: string;
  nodeKey: string;
  node: TraceGraphNode | undefined;
  edge: TraceGraphEdge | null;
  parent: LineageLine | null;
  depth: number;
  mark: LineageMark;
  stage: LineageStage;
  children: LineageLine[];
  groups: LineageGroup[];
  bundle: { key: string; index: number } | null;
  stocks: TraceGraphNode[];
}

export type LineageGroup =
  | { type: 'line'; line: LineageLine }
  | { type: 'bundle'; key: string; kind: TraceNodeKind; members: LineageLine[] };

export interface Lineage {
  root: LineageLine;
  all: LineageLine[];
  total: number;
  canExpandAll: boolean;
}

export interface TreeView {
  collapsed: ReadonlySet<string>;
  bundles: ReadonlyMap<string, number>;
  located: string | null;
}

export type VisibleRow =
  | {
      type: 'node';
      key: string;
      depth: number;
      line: LineageLine;
      expandable: boolean;
      expanded: boolean;
      located: boolean;
    }
  | {
      type: 'bundle';
      key: string;
      depth: number;
      kind: TraceNodeKind;
      count: number;
      open: boolean;
      qty: number | null;
      uomCode: string | null;
      parent: LineageLine;
    }
  | {
      type: 'more';
      key: string;
      depth: number;
      bundleKey: string;
      remaining: number;
      next: number;
    };

export type TraceBlockedReason = 'BACKWARD' | 'FORWARD' | 'WIP';

export const traceBlockedOf = (line: LineageLine): TraceBlockedReason | null => {
  if (line.node?.workOrder?.traceBlockedCode !== 'NOT_FINALIZED') return null;
  if (line.edge?.kind === 'PRODUCED_BY') {
    return line.parent?.stage === 'SEMI_LOT' ? 'WIP' : 'BACKWARD';
  }
  return 'FORWARD';
};

export const blockedWorkOrders = (
  lineage: Lineage,
): { workOrderNos: string[]; forward: boolean } | null => {
  const seen = new Map<string, TraceBlockedReason>();
  for (const line of lineage.all) {
    const reason = traceBlockedOf(line);
    const no = line.node?.workOrder?.workOrderNo;
    if (reason !== null && no !== undefined && !seen.has(no)) seen.set(no, reason);
  }
  if (seen.size === 0) return null;
  return {
    workOrderNos: [...seen.keys()],
    forward: [...seen.values()].includes('FORWARD'),
  };
};

export const hasNotFinalized = (graph: TraceGraph): boolean =>
  graph.nodes.some((node) => node.workOrder?.traceBlockedCode === 'NOT_FINALIZED');

export const splitStageOf = (node: TraceGraphNode): 'SPLIT_LOT' | 'SEPARATED_LOT' =>
  (node.split?.goodsIssueNo ?? null) === null && node.lot?.lotTypeCode !== 'MATERIAL'
    ? 'SEPARATED_LOT'
    : 'SPLIT_LOT';

const stageOf = (
  node: TraceGraphNode | undefined,
  edge: TraceGraphEdge | null,
  outKinds: ReadonlySet<string>,
  parent: TraceGraphNode | undefined,
): LineageStage => {
  if (edge?.kind === 'SPLIT_FROM') {
    return parent?.kind === 'SPLIT_LOT' && splitStageOf(parent) === 'SEPARATED_LOT'
      ? 'SEPARATED_ORIGIN'
      : 'SPLIT_ORIGIN';
  }
  if (edge?.kind === 'REFILL') return 'REFILLED_LOT';
  if (edge?.kind === 'REFILL_FROM') return 'REFILL_SOURCE';
  if (node === undefined) return 'PRODUCTION_LOT';
  if (node.kind === 'SPLIT_LOT') return splitStageOf(node);
  if (node.kind === 'PRODUCTION_LOT' && node.lot?.lotTypeCode === WIP_LOT_TYPE) return 'SEMI_LOT';
  if (node.kind === 'PRODUCTION_LOT' && (edge?.kind === 'CONSUMED' || outKinds.has('CONSUMED'))) {
    return 'SEMI_LOT';
  }
  return node.kind;
};

const isHiddenEdge = (edge: TraceGraphEdge, parentStage: LineageStage): boolean =>
  edge.kind === 'RECEIVED_FROM' || (edge.kind === 'SPLIT_FROM' && parentStage === 'SPLIT_LOT');

export const buildLineage = (graph: TraceGraph): Lineage => {
  const nodes = new Map(graph.nodes.map((node) => [node.nodeKey, node]));
  const out = new Map<string, TraceGraphEdge[]>();
  for (const edge of graph.edges) {
    const list = out.get(edge.from);
    if (list === undefined) out.set(edge.from, [edge]);
    else list.push(edge);
  }
  const outKinds = (key: string): Set<string> =>
    new Set((out.get(key) ?? []).map((edge) => edge.kind));

  const all: LineageLine[] = [];
  const expanded = new Set<string>();
  const path = new Set<string>();

  const make = (
    nodeKey: string,
    key: string,
    edge: TraceGraphEdge | null,
    parent: LineageLine | null,
    mark: LineageMark,
  ): LineageLine => {
    const node = nodes.get(nodeKey);
    const line: LineageLine = {
      key,
      nodeKey,
      node,
      edge,
      parent,
      depth: parent === null ? 0 : parent.depth + 1,
      mark,
      stage: stageOf(node, edge, outKinds(nodeKey), parent?.node),
      children: [],
      groups: [],
      bundle: null,
      stocks: [],
    };
    all.push(line);
    return line;
  };

  const visit = (line: LineageLine): void => {
    expanded.add(line.nodeKey);
    path.add(line.nodeKey);
    (out.get(line.nodeKey) ?? []).forEach((edge, index) => {
      const stock = edge.kind === 'STOCKED' ? nodes.get(edge.to) : undefined;
      if (stock?.kind === 'STOCK') {
        line.stocks.push(stock);
        return;
      }
      if (isHiddenEdge(edge, line.stage)) return;
      const key = `${line.key}.${String(index)}`;
      const mark: LineageMark = path.has(edge.to)
        ? 'cycle'
        : expanded.has(edge.to)
          ? 'duplicate'
          : 'none';
      const child = make(edge.to, key, edge, line, mark);
      line.children.push(child);
      if (mark === 'none') visit(child);
    });
    path.delete(line.nodeKey);
    line.groups = groupChildren(line);
  };

  const root = make(graph.root, '0', null, null, 'none');
  visit(root);
  return { root, all, total: all.length, canExpandAll: all.length <= FIRST_VIEW_CAP };
};

const groupChildren = (line: LineageLine): LineageGroup[] => {
  const byKind = new Map<string, LineageLine[]>();
  for (const child of line.children) {
    const kind = child.node?.kind ?? 'UNKNOWN';
    const list = byKind.get(kind);
    if (list === undefined) byKind.set(kind, [child]);
    else list.push(child);
  }
  const groups: LineageGroup[] = [];
  const placed = new Set<string>();
  for (const child of line.children) {
    const kind = child.node?.kind ?? 'UNKNOWN';
    const members = byKind.get(kind) ?? [];
    if (members.length <= BUNDLE_THRESHOLD || child.node === undefined) {
      groups.push({ type: 'line', line: child });
      continue;
    }
    if (placed.has(kind)) continue;
    placed.add(kind);
    const key = `${line.key}#${kind}`;
    members.forEach((member, index) => {
      member.bundle = { key, index };
    });
    groups.push({ type: 'bundle', key, kind: child.node.kind, members });
  }
  return groups;
};

const bundlesOf = (lineage: Lineage): { key: string; size: number }[] =>
  lineage.all.flatMap((line) =>
    line.groups.flatMap((group) =>
      group.type === 'bundle' ? [{ key: group.key, size: group.members.length }] : [],
    ),
  );

export const expandAll = (lineage: Lineage): TreeView => ({
  collapsed: new Set(),
  bundles: new Map(bundlesOf(lineage).map((bundle) => [bundle.key, bundle.size])),
  located: null,
});

export const anyExpanded = (lineage: Lineage, view: TreeView): boolean =>
  view.bundles.size > 0 ||
  lineage.all.some(
    (line) => line.depth > 0 && line.children.length > 0 && !view.collapsed.has(line.key),
  );

export const canToggleAll = (lineage: Lineage): boolean =>
  lineage.all.some(
    (line) =>
      (line.depth > 0 && line.children.length > 0) ||
      line.groups.some((group) => group.type === 'bundle'),
  );

export const collapseAll = (lineage: Lineage): TreeView => ({
  collapsed: new Set(
    lineage.all
      .filter((line) => line.depth > 0 && line.children.length > 0)
      .map((line) => line.key),
  ),
  bundles: new Map(),
  located: null,
});

const toDepth = (lineage: Lineage, depth: number): TreeView => ({
  collapsed: new Set(
    lineage.all
      .filter((line) => line.depth >= depth && line.children.length > 0)
      .map((line) => line.key),
  ),
  bundles: new Map(),
  located: null,
});

export const firstView = (lineage: Lineage): TreeView => {
  if (lineage.canExpandAll) return expandAll(lineage);
  for (let depth = FIRST_VIEW_DEPTH; depth > 0; depth -= 1) {
    const view = toDepth(lineage, depth);
    if (visibleRows(lineage, view).length <= FIRST_VIEW_CAP) return view;
  }
  return toDepth(lineage, 0);
};

export const toggleRow = (view: TreeView, key: string): TreeView => {
  const collapsed = new Set(view.collapsed);
  if (collapsed.has(key)) collapsed.delete(key);
  else collapsed.add(key);
  return { ...view, collapsed };
};

export const openBundle = (view: TreeView, key: string): TreeView => {
  const bundles = new Map(view.bundles);
  bundles.set(key, (bundles.get(key) ?? 0) + BUNDLE_PAGE);
  return { ...view, bundles };
};

export const closeBundle = (view: TreeView, key: string): TreeView => {
  const bundles = new Map(view.bundles);
  bundles.delete(key);
  return { ...view, bundles };
};

export const visibleRows = (lineage: Lineage, view: TreeView): VisibleRow[] => {
  const rows: VisibleRow[] = [];
  const walk = (line: LineageLine, depth: number): void => {
    const expandable = line.children.length > 0;
    const expanded = expandable && !view.collapsed.has(line.key);
    rows.push({
      type: 'node',
      key: line.key,
      depth,
      line,
      expandable,
      expanded,
      located: view.located === line.key,
    });
    if (!expanded) return;
    for (const group of line.groups) {
      if (group.type === 'line') {
        walk(group.line, depth + 1);
        continue;
      }
      const shown = view.bundles.get(group.key);
      const qtys = group.members.map((member) => member.edge?.qty ?? null);
      const uoms = new Set(group.members.map((member) => member.node?.uomCode ?? null));
      const summable = qtys.every((qty) => qty !== null) && uoms.size === 1;
      rows.push({
        type: 'bundle',
        key: group.key,
        depth: depth + 1,
        kind: group.kind,
        count: group.members.length,
        open: shown !== undefined,
        qty: summable ? qtys.reduce<number>((sum, qty) => sum + (qty ?? 0), 0) : null,
        uomCode: summable ? ([...uoms][0] ?? null) : null,
        parent: line,
      });
      if (shown === undefined) continue;
      group.members.slice(0, shown).forEach((member) => {
        walk(member, depth + 2);
      });
      const remaining = group.members.length - shown;
      if (remaining > 0) {
        rows.push({
          type: 'more',
          key: `${group.key}:more`,
          depth: depth + 2,
          bundleKey: group.key,
          remaining,
          next: Math.min(BUNDLE_PAGE, remaining),
        });
      }
    }
  };
  walk(lineage.root, 0);
  return rows;
};

export const locate = (
  lineage: Lineage,
  view: TreeView,
  nodeKey: string,
): { view: TreeView; rowKey: string } | null => {
  const target =
    lineage.all.find((line) => line.nodeKey === nodeKey && line.mark === 'none') ??
    lineage.all.find((line) => line.nodeKey === nodeKey);
  if (target === undefined) return null;
  const collapsed = new Set(view.collapsed);
  const bundles = new Map(view.bundles);
  for (let line: LineageLine | null = target; line !== null; line = line.parent) {
    if (line !== target) collapsed.delete(line.key);
    if (line.bundle !== null) {
      const need = Math.ceil((line.bundle.index + 1) / BUNDLE_PAGE) * BUNDLE_PAGE;
      bundles.set(line.bundle.key, Math.max(bundles.get(line.bundle.key) ?? 0, need));
    }
  }
  return { view: { collapsed, bundles, located: target.key }, rowKey: target.key };
};
