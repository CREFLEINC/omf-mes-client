import type { MobileRelease } from '@omf-mes/api-client';

export type ReleaseLookup =
  | { status: 'found'; release: MobileRelease }
  | { status: 'none' }
  | { status: 'failed' };

export type UpdateDecision =
  | { kind: 'none' }
  | { kind: 'check-failed' }
  | { kind: 'optional' | 'required'; release: MobileRelease; snoozed: boolean };

export const decideUpdate = (input: {
  currentVersionCode: number;
  lookup: ReleaseLookup;
  snoozedOn: string | null;
  today: string;
}): UpdateDecision => {
  const { currentVersionCode, lookup, snoozedOn, today } = input;
  if (lookup.status === 'failed') return { kind: 'check-failed' };
  if (lookup.status === 'none') return { kind: 'none' };
  const { release } = lookup;
  if (release.versionCode <= currentVersionCode) return { kind: 'none' };
  if (currentVersionCode < release.minRequiredVersionCode) {
    return { kind: 'required', release, snoozed: false };
  }
  return { kind: 'optional', release, snoozed: snoozedOn === today };
};

export const updateBlockedByOutbox = (pending: number): boolean => pending > 0;
