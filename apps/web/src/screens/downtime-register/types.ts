import type { components } from '@omf-mes/api-client';

type BreakdownResponse = components['schemas']['Breakdown'];

export interface BreakdownView {
  breakdownId: number;
  breakdownNo: string | null;
  symptom: string;
  stoppedAt: string | null;
}

export const toBreakdownView = (breakdown: BreakdownResponse): BreakdownView => ({
  breakdownId: breakdown.breakdownId,
  breakdownNo: breakdown.breakdownNo ?? null,
  symptom: breakdown.symptom,
  stoppedAt: breakdown.stoppedAt ?? null,
});
