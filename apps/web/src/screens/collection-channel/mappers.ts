import type { components } from '@omf-mes/api-client';

import type { ChannelFormValues, CollectionChannel } from './types';

type CollectionChannelCreate = components['schemas']['CollectionChannelCreate'];
type CollectionChannelUpdate = components['schemas']['CollectionChannelUpdate'];

export const emptyFormValues = (): ChannelFormValues => ({
  channelKey: '',
  signalName: '',
  unitCode: '',
  inspectionItemId: null,
  itemId: null,
  processId: null,
});

export const formValuesFrom = (channel: CollectionChannel): ChannelFormValues => ({
  channelKey: channel.channelKey,
  signalName: channel.signalName ?? '',
  unitCode: channel.unitCode ?? '',
  inspectionItemId: channel.inspectionItemId ?? null,
  itemId: channel.itemId ?? null,
  processId: channel.processId ?? null,
});

const trimmed = (value: string): string => value.trim();

export const toChannelCreate = (
  values: ChannelFormValues,
  equipmentId: number,
): CollectionChannelCreate => {
  const signalName = trimmed(values.signalName);
  const unitCode = trimmed(values.unitCode);

  return {
    equipmentId,
    channelKey: trimmed(values.channelKey),
    ...(signalName === '' ? {} : { signalName }),
    ...(unitCode === '' ? {} : { unitCode }),
    ...(values.inspectionItemId === null ? {} : { inspectionItemId: values.inspectionItemId }),
    itemId: values.itemId,
    processId: values.processId,
  };
};

export const toChannelUpdate = (
  values: ChannelFormValues,
  current: Pick<CollectionChannel, 'isActive'>,
): CollectionChannelUpdate => ({
  signalName: trimmed(values.signalName),
  ...(trimmed(values.unitCode) === '' ? {} : { unitCode: trimmed(values.unitCode) }),
  inspectionItemId: values.inspectionItemId,
  itemId: values.itemId,
  processId: values.processId,
  isActive: current.isActive,
});
