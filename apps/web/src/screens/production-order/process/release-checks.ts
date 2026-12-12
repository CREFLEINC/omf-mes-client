export type CheckState = 'ok' | 'warn' | 'none' | 'pending';

export type SummaryPart = string | readonly [label: string, value: string];

export interface SectionCheck {
  state: CheckState;
  summary: SummaryPart[];
  alerts?: string[];
}

export type CheckKey = 'plan' | 'assign' | 'material' | 'terminal';

export const CHECK_KEYS: readonly CheckKey[] = ['plan', 'assign', 'material', 'terminal'];

export const needsCheck = (checks: readonly (SectionCheck | undefined)[]): boolean =>
  checks.some((check) => check?.state === 'warn');
