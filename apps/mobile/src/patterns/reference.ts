import { messages } from '@omf-mes/i18n';

export type ReferenceState =
  | { kind: 'empty' }
  | { kind: 'named'; label: string }
  | { kind: 'unknown' }
  | { kind: 'loading' }
  | { kind: 'failed' };

export type ReferenceResolver = (id: number | null | undefined) => ReferenceState;

const t = messages.common.reference;

export const referenceLabel = (state: ReferenceState): string => {
  switch (state.kind) {
    case 'named':
      return state.label;
    case 'empty':
      return t.empty;
    case 'unknown':
      return t.unknown;
    case 'loading':
      return t.loading;
    case 'failed':
      return t.failedOffline;
  }
};

export const referenceFromQuery = <T>(
  result: { isError: boolean; isPending: boolean; data?: Map<number, T> },
  label: (value: T) => string,
): ReferenceResolver => {
  return (id) => {
    if (id === null || id === undefined) {
      return { kind: 'empty' };
    }

    if (result.isError) {
      return { kind: 'failed' };
    }

    const found = result.data?.get(id);

    if (found !== undefined) {
      return { kind: 'named', label: label(found) };
    }

    return result.isPending ? { kind: 'loading' } : { kind: 'unknown' };
  };
};
