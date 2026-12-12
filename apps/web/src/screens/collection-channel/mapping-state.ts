import { messages } from '@omf-mes/i18n';

import type { CollectionChannel } from './types';

const t = messages.collectionChannel;

export type MappingWarning = 'staleRevision' | 'unitMismatch';

export const inspectionItemText = (channel: CollectionChannel): string => {
  const code = channel.inspectionItemCode ?? '';
  const name = channel.inspectionItemName ?? '';

  if (code !== '' && name !== '') return t.mapping.itemLabel(code, name);

  return code !== '' ? code : name !== '' ? name : t.mapping.mapped;
};

export const lacksItemName = (channel: CollectionChannel): boolean =>
  (channel.inspectionItemId ?? null) !== null &&
  (channel.inspectionItemCode ?? '') === '' &&
  (channel.inspectionItemName ?? '') === '';

export const isStaleRevision = (channel: CollectionChannel): boolean =>
  channel.inspectionItemIsCurrentRevision === false;

export const hasUnitMismatch = (channel: CollectionChannel): boolean => {
  const channelUnit = channel.unitCode ?? '';
  const itemUnit = channel.inspectionItemUnitCode ?? '';

  return channelUnit !== '' && itemUnit !== '' && channelUnit !== itemUnit;
};

export const mappingWarnings = (channel: CollectionChannel): MappingWarning[] => {
  const warnings: MappingWarning[] = [];

  if (isStaleRevision(channel)) warnings.push('staleRevision');
  if (hasUnitMismatch(channel)) warnings.push('unitMismatch');

  return warnings;
};

export const warningRowText = (channel: CollectionChannel, warning: MappingWarning): string =>
  warning === 'staleRevision'
    ? t.warnings.staleRevisionRow(channel.inspectionPlanVersion ?? null)
    : t.warnings.unitMismatchRow(channel.unitCode ?? '', channel.inspectionItemUnitCode ?? '');

export interface WarningCounts {
  staleRevision: number;
  unitMismatch: number;
}

export const countWarnings = (channels: readonly CollectionChannel[]): WarningCounts => ({
  staleRevision: channels.filter(isStaleRevision).length,
  unitMismatch: channels.filter(hasUnitMismatch).length,
});

export const warningSummaryLines = (counts: WarningCounts): string[] => {
  const lines: string[] = [];

  if (counts.staleRevision > 0) lines.push(t.warnings.staleRevision(counts.staleRevision));
  if (counts.unitMismatch > 0) lines.push(t.warnings.unitMismatch(counts.unitMismatch));

  return lines;
};
