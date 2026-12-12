import { messages } from '@omf-mes/i18n';

import type { ChannelFilters, CollectionChannel } from './types';

export const isUnmapped = (channel: CollectionChannel): boolean =>
  channel.inspectionItemId === undefined || channel.inspectionItemId === null;

export const countUnmapped = (channels: readonly CollectionChannel[]): number =>
  channels.filter(isUnmapped).length;

export const visibleChannels = (
  channels: readonly CollectionChannel[],
  filters: ChannelFilters,
): CollectionChannel[] => (filters.unmappedOnly ? channels.filter(isUnmapped) : [...channels]);

export const channelLimitNote = (
  shown: number,
  totalCount: number | null,
  pageSize: number,
): string | null => {
  if (totalCount !== null) {
    return totalCount > shown
      ? messages.collectionChannel.channels.listTruncated(shown, totalCount)
      : null;
  }

  return shown >= pageSize ? messages.collectionChannel.channels.mayHaveMore(shown) : null;
};

export const unmappedScopeNote = (
  unmappedOnly: boolean,
  limitNote: string | null,
): string | null =>
  unmappedOnly && limitNote !== null
    ? messages.collectionChannel.channels.unmappedOnLoadedOnly
    : null;
