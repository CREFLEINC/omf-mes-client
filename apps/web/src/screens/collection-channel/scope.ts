import { messages } from '@omf-mes/i18n';

import type { CollectionChannel } from './types';

const t = messages.collectionChannel.scope;

export const hasScope = (channel: CollectionChannel): boolean =>
  (channel.itemId ?? null) !== null || (channel.processId ?? null) !== null;

const scopeParts = (channel: CollectionChannel): string[] => {
  const parts: string[] = [];

  if ((channel.itemId ?? null) !== null) {
    parts.push(t.entry(t.item, channel.itemCode ?? messages.common.reference.unknown));
  }

  if ((channel.processId ?? null) !== null) {
    parts.push(t.entry(t.process, channel.processCode ?? messages.common.reference.unknown));
  }

  return parts;
};

export const scopeText = (channel: CollectionChannel): string => {
  const parts = scopeParts(channel);

  return parts.length === 0 ? t.all : parts.join(t.join);
};

export const scopeLines = (channel: CollectionChannel): string[] => {
  const parts = scopeParts(channel);

  return parts.length === 0 ? [t.all] : parts;
};

export const asScopeId = (value: string): number | null => {
  if (value === '') return null;

  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};
