import type {
  InboundLot,
  InboundLotAllocationCandidate,
  InboundLotDetail,
  InboundLotFinalizeBlocker,
  InboundLotMaterialLot,
  InboundLotPoAllocation,
  InboundLotWorkRecordErrorDetails,
} from '@omf-mes/api-client';

export type WorkRecordLot = InboundLot;
export type WorkRecordDetail = InboundLotDetail;
export type Candidate = InboundLotAllocationCandidate;
export type Allocation = InboundLotPoAllocation;
export type MaterialLot = InboundLotMaterialLot;
export type FinalizeBlocker = InboundLotFinalizeBlocker;
export type ErrorDetails = InboundLotWorkRecordErrorDetails;
