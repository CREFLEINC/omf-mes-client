import type { ApiClient, components } from '@omf-mes/api-client';
import { useQueries, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';

import { useApiClient } from './api-context';

type Bom = components['schemas']['Bom'];
type BomComponent = components['schemas']['BomComponent'];

export const MAX_DEPTH = 20;

export interface BomTreeRoot {
  itemId: number;
  bomId: number;
}

export type BomTreeNodeState =
  'expanded' | 'collapsed' | 'leaf' | 'loading' | 'failed' | 'cycle' | 'depthLimit';

export interface BomTreeRow {
  key: string;
  depth: number;
  rails: readonly boolean[];
  isLast: boolean;
  itemId: number;
  parentItemId: number | null;
  component: BomComponent | null;
  state: BomTreeNodeState;
}

type Lookup<T> = T | 'pending' | 'error';

export interface BomTreeLookup {
  boms: (itemId: number) => Lookup<Bom[]>;
  components: (bomId: number) => Lookup<BomComponent[]>;
}

export const pickBom = (boms: readonly Bom[]): Bom | undefined =>
  boms.find((bom) => bom.isDefault) ?? boms[0];

export interface BomTreeWalk {
  rows: BomTreeRow[];
  itemIds: number[];
  bomIds: number[];
}

export const walkBomTree = (
  root: BomTreeRoot,
  lookup: BomTreeLookup,
  collapsed: ReadonlySet<string>,
): BomTreeWalk => {
  const rows: BomTreeRow[] = [];
  const itemIds = new Set<number>();
  const bomIds = new Set<number>();

  const visit = (
    itemId: number,
    component: BomComponent | null,
    knownBomId: number | null,
    depth: number,
    ancestors: readonly number[],
    key: string,
    rails: readonly boolean[],
    isLast: boolean,
  ): void => {
    const parentItemId = ancestors.at(-1) ?? null;
    const row: BomTreeRow = {
      key,
      depth,
      rails,
      isLast,
      itemId,
      parentItemId,
      component,
      state: 'leaf',
    };
    rows.push(row);

    if (ancestors.includes(itemId)) {
      row.state = 'cycle';
      return;
    }

    let bomId = knownBomId;
    if (bomId === null) {
      itemIds.add(itemId);
      const boms = lookup.boms(itemId);
      if (boms === 'pending' || boms === 'error') {
        row.state = boms === 'pending' ? 'loading' : 'failed';
        return;
      }
      const bom = pickBom(boms);
      if (bom === undefined) return;
      bomId = bom.bomId;
    }

    if (depth >= MAX_DEPTH) {
      row.state = 'depthLimit';
      return;
    }
    if (collapsed.has(key)) {
      row.state = 'collapsed';
      return;
    }

    bomIds.add(bomId);
    const children = lookup.components(bomId);
    if (children === 'pending' || children === 'error') {
      row.state = children === 'pending' ? 'loading' : 'failed';
      return;
    }
    if (children.length === 0) return;

    row.state = 'expanded';
    const path = [...ancestors, itemId];
    const childRails = depth === 0 ? [] : [...rails, !isLast];
    const sorted = [...children].sort((left, right) => left.sequenceNo - right.sequenceNo);
    sorted.forEach((child, index) => {
      visit(
        child.componentItemId,
        child,
        null,
        depth + 1,
        path,
        `${key}/${String(child.bomComponentId)}`,
        childRails,
        index === sorted.length - 1,
      );
    });
  };

  visit(root.itemId, null, root.bomId, 0, [], String(root.itemId), [], true);

  return { rows, itemIds: [...itemIds], bomIds: [...bomIds] };
};

const cached = <T>(queryClient: QueryClient, queryKey: QueryKey): Lookup<T> => {
  const state = queryClient.getQueryState<T>(queryKey);
  if (state?.data !== undefined) return state.data;
  return state?.status === 'error' ? 'error' : 'pending';
};

const EMPTY_WALK: BomTreeWalk = { rows: [], itemIds: [], bomIds: [] };

export interface BomTreeSource {
  listKey: (itemId: number) => QueryKey;
  componentsKey: (bomId: number) => QueryKey;
  fetchList: (api: ApiClient, itemId: number) => Promise<Bom[]>;
  fetchComponents: (api: ApiClient, bomId: number) => Promise<BomComponent[]>;
}

export const useBomTree = (
  root: BomTreeRoot | null,
  collapsed: ReadonlySet<string>,
  source: BomTreeSource,
): BomTreeRow[] => {
  const api = useApiClient();
  const queryClient = useQueryClient();

  const walk =
    root === null
      ? EMPTY_WALK
      : walkBomTree(
          root,
          {
            boms: (itemId) => cached<Bom[]>(queryClient, source.listKey(itemId)),
            components: (bomId) => cached<BomComponent[]>(queryClient, source.componentsKey(bomId)),
          },
          collapsed,
        );

  const subscribe = (results: { status: string; dataUpdatedAt: number }[]): string =>
    results.map((result) => `${result.status}:${String(result.dataUpdatedAt)}`).join('|');

  useQueries({
    queries: walk.itemIds.map((itemId) => ({
      queryKey: source.listKey(itemId),
      queryFn: () => source.fetchList(api, itemId),
    })),
    combine: subscribe,
  });
  useQueries({
    queries: walk.bomIds.map((bomId) => ({
      queryKey: source.componentsKey(bomId),
      queryFn: () => source.fetchComponents(api, bomId),
    })),
    combine: subscribe,
  });

  return walk.rows;
};
