export type WriteTargetSignature = string;

export const targetSignatureOf = (
  inspectionRequestId: number,
  previousResultId: number | null,
): WriteTargetSignature => `ir:${String(inspectionRequestId)}/prev:${String(previousResultId)}`;
