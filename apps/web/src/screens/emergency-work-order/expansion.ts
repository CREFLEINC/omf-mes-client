import type { Bom, Routing, RoutingOperation } from './types';

export interface LoadState<TValue> {
  isLoading: boolean;
  isError: boolean;
  value: TValue | undefined;
}

export interface ExpansionInput {
  itemId: number | null;
  boms: LoadState<Bom[]>;
  routings: LoadState<Routing[]>;
  selectedRoutingId: number | null;
  operations: LoadState<RoutingOperation[]>;
}

export type ExpansionState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'blocked'; reason: ExpansionBlockReason }
  | { kind: 'needsRevision'; routings: Routing[] }
  | { kind: 'ready'; bom: Bom; routing: Routing; operations: RoutingOperation[] };

export type ExpansionBlockReason =
  'bomMissing' | 'routingMissing' | 'bothMissing' | 'operationsMissing';

const defaultBom = (boms: Bom[]): Bom | undefined => boms.find((bom) => bom.isDefault) ?? boms[0];

const isUnsettled = <TValue>(state: LoadState<TValue>): boolean =>
  state.isLoading || state.value === undefined;

export const resolveExpansion = (input: ExpansionInput): ExpansionState => {
  if (input.itemId === null) return { kind: 'idle' };

  if (input.boms.isError || input.routings.isError) return { kind: 'error' };
  if (isUnsettled(input.boms) || isUnsettled(input.routings)) return { kind: 'loading' };

  const boms = (input.boms.value ?? []).filter((bom) => bom.parentItemId === input.itemId);
  const routings = (input.routings.value ?? []).filter(
    (routing) => routing.itemId === input.itemId,
  );
  const bom = defaultBom(boms);
  const hasBom = bom !== undefined;
  const hasRouting = routings.length > 0;

  if (!hasBom && !hasRouting) return { kind: 'blocked', reason: 'bothMissing' };
  if (!hasBom) return { kind: 'blocked', reason: 'bomMissing' };
  if (!hasRouting) return { kind: 'blocked', reason: 'routingMissing' };

  const routing = routings.find((candidate) => candidate.routingId === input.selectedRoutingId);
  if (routing === undefined) return { kind: 'needsRevision', routings };

  if (input.operations.isError) return { kind: 'error' };
  if (isUnsettled(input.operations)) return { kind: 'loading' };

  const operations = (input.operations.value ?? []).filter(
    (operation) => operation.routingId === routing.routingId,
  );
  if (!operations.some((operation) => operation.mesManaged)) {
    return { kind: 'blocked', reason: 'operationsMissing' };
  }

  return { kind: 'ready', bom, routing, operations: sortedBySeq(operations) };
};

const sortedBySeq = (operations: RoutingOperation[]): RoutingOperation[] =>
  [...operations].sort((left, right) => left.operationSeq - right.operationSeq);

export const issueRoutingOperationId = (state: ExpansionState): number | null =>
  state.kind === 'ready'
    ? (state.operations.find((operation) => operation.mesManaged)?.routingOperationId ?? null)
    : null;
