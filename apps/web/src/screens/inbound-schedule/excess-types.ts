import type { components, paths } from '@omf-mes/api-client';

type UnallocatedGet = paths['/logistics/inbound-unallocated']['get'];
type CandidatesGet =
  paths['/logistics/inbound-receipt-lines/{inboundReceiptLineId}/allocation-candidates']['get'];

export type OrderLineRef = components['schemas']['InboundAllocationOrderLine'];

export type InboundAllocation = components['schemas']['InboundAllocation'];

export type UnallocatedLine = components['schemas']['InboundUnallocatedLine'];

export type UnallocatedListResult = UnallocatedGet['responses'][200]['content']['application/json'];

export type UnallocatedQuery = NonNullable<UnallocatedGet['parameters']['query']>;

export type ExcessCandidate = components['schemas']['InboundAllocationCandidate'];

export type ExcessCandidateListResult =
  CandidatesGet['responses'][200]['content']['application/json'];

export const NO_ORDER_EXCEPTION_TYPES: readonly string[] = ['CUSTOMER_SUPPLY', 'FREE_SAMPLE'];
