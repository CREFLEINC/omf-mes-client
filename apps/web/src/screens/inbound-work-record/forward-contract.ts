import type {
  InboundLot,
  InboundLotAllocationCandidate,
  InboundLotCustomsMissing,
  InboundLotCustomsMissingLine,
  InboundLotDetail,
  InboundLotFinalizeBlocker,
  InboundLotMaterialLot,
  InboundLotPoAllocation,
  InboundLotReplacementCandidate,
  InboundLotWorkRecordErrorDetails,
} from '@omf-mes/api-client';

export type WorkRecordLot = InboundLot;
export type WorkRecordDetail = InboundLotDetail;
export type Candidate = InboundLotAllocationCandidate;
export type ReplacementCandidate = InboundLotReplacementCandidate;
export type Allocation = InboundLotPoAllocation;
export type MaterialLot = InboundLotMaterialLot;
export type FinalizeBlocker = InboundLotFinalizeBlocker;
export type ErrorDetails = InboundLotWorkRecordErrorDetails;
export type CustomsMissing = InboundLotCustomsMissing;
export type CustomsMissingLine = InboundLotCustomsMissingLine;
