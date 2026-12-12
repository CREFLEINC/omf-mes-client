export type JudgmentDirection = 'release' | 'hold' | 'pending' | 'unknown';

const DIRECTION_OF: Record<string, JudgmentDirection> = {
  ACCEPTED: 'release',
  REJECTED: 'hold',
  HELD: 'pending',
};

export const toJudgmentDirection = (overallJudgmentCode: string): JudgmentDirection =>
  DIRECTION_OF[overallJudgmentCode] ?? 'unknown';
