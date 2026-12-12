import { messages } from '@omf-mes/i18n';

const t = messages.taskFlow.record;

export const summaryOfNames = (names: readonly string[]): string | undefined => {
  const known = names.map((name) => name.trim()).filter((name) => name !== '');

  if (known.length === 0) {
    return names.length === 0 ? undefined : t.count(names.length);
  }

  const first = known[0] as string;

  return names.length === 1 ? first : t.andMore(first, names.length - 1);
};

export const joinSummary = (...parts: (string | null | undefined)[]): string | undefined => {
  const text = parts
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '')
    .join(' ');

  return text === '' ? undefined : text;
};
