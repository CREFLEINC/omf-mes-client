
export type DispositionChoice = 'REWORK' | 'SCRAP';

export type DispositionState = DispositionChoice | null;

export const canChooseDisposition = (rejectedMicro: bigint | null): boolean =>
  rejectedMicro !== null && rejectedMicro > 0n;

export const settleDisposition = (
  current: DispositionState,
  rejectedMicro: bigint | null,
): DispositionState => (canChooseDisposition(rejectedMicro) ? current : null);
