import { messages } from '@omf-mes/i18n';

import type { ChannelFormValues } from './types';

const t = messages.collectionChannel.validation;

export const CHANNEL_FORM_FIELDS: readonly string[] = [
  'channelKey',
  'signalName',
  'unitCode',
  'itemId',
  'processId',
];

export const validateChannel = (values: ChannelFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.channelKey === '') {
    errors.channelKey = t.required;
  } else if (values.channelKey.trim() === '') {
    errors.channelKey = t.channelKeyBlank;
  }

  return errors;
};
