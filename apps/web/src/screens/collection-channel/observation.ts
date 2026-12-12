import { messages } from '@omf-mes/i18n';

import type { CollectionChannelObservation } from './types';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.collectionChannel.importLog;

export const isAlreadyMapped = (observation: CollectionChannelObservation): boolean =>
  observation.alreadyMapped === true;

export const isSelectable = (observation: CollectionChannelObservation): boolean =>
  !isAlreadyMapped(observation);

export const toggleSelected = (
  selected: readonly string[],
  observation: CollectionChannelObservation,
): string[] => {
  if (!isSelectable(observation)) return [...selected];

  return selected.includes(observation.channelKey)
    ? selected.filter((key) => key !== observation.channelKey)
    : [...selected, observation.channelKey];
};

export const retainSelectable = (
  selected: readonly string[],
  observations: readonly CollectionChannelObservation[],
): string[] => {
  const selectable = new Set(observations.filter(isSelectable).map((item) => item.channelKey));

  return selected.filter((key) => selectable.has(key));
};

export interface ImportOutcome {
  channelKey: string;
  reason: string | null;
}

export interface ImportSummary {
  createdCount: number;
  failed: ImportOutcome[];
}

export const summarize = (outcomes: readonly ImportOutcome[]): ImportSummary => ({
  createdCount: outcomes.filter((outcome) => outcome.reason === null).length,
  failed: outcomes.filter((outcome) => outcome.reason !== null),
});

export const failedLine = (outcome: ImportOutcome): string =>
  t.failedRow(outcome.channelKey, outcome.reason ?? t.unknownReason);

export const orNotRecorded = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.notRecorded : value;

export const formatObservedAt = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
