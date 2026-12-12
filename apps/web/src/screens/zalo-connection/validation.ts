import { messages } from '@omf-mes/i18n';

import type { Connection, ConnectionFormValues, ConnectionReplace, SaveSection } from './types';

const t = messages.zaloConnection.errors;

const APP_ID = /^[0-9]{1,40}$/;
const TEMPLATE_ID = /^[A-Za-z0-9]{1,40}$/;
const INTEGER = /^[0-9]+$/;
const SECRET_KEY_MAX = 200;
const REFRESH_TOKEN_MAX = 2000;

export const toFormValues = (connection: Connection): ConnectionFormValues => ({
  appId: connection.appId ?? '',
  secretKey: null,
  refreshToken: null,
  paramMaxLength: String(connection.paramMaxLength),
  templates: Object.fromEntries(
    connection.templates.map((item) => [item.eventCode, item.templateId ?? '']),
  ),
});

const secretError = (value: string | null, max: number): string | undefined => {
  if (value === null) return undefined;
  if (value === '') return t.secretRequired;
  return value.length > max ? t.secretTooLong(max) : undefined;
};

export const validateConnection = (values: ConnectionFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};
  const appId = values.appId.trim();
  if (appId !== '' && !APP_ID.test(appId)) errors.appId = t.appId;

  const secretKey = secretError(values.secretKey, SECRET_KEY_MAX);
  if (secretKey !== undefined) errors.secretKey = secretKey;
  const refreshToken = secretError(values.refreshToken, REFRESH_TOKEN_MAX);
  if (refreshToken !== undefined) errors.refreshToken = refreshToken;

  const length = values.paramMaxLength.trim();
  if (!INTEGER.test(length) || Number(length) < 20 || Number(length) > 400) {
    errors.paramMaxLength = t.paramMaxLength;
  }

  for (const [eventCode, templateId] of Object.entries(values.templates)) {
    const value = templateId.trim();
    if (value !== '' && !TEMPLATE_ID.test(value)) errors[`templates.${eventCode}`] = t.templateId;
  }

  return errors;
};

export const toReplaceBody = (
  values: ConnectionFormValues,
  eventOrder: readonly string[],
): ConnectionReplace => ({
  appId: values.appId.trim() === '' ? null : values.appId.trim(),
  ...(values.secretKey === null ? {} : { secretKey: values.secretKey }),
  ...(values.refreshToken === null ? {} : { refreshToken: values.refreshToken }),
  paramMaxLength: Number(values.paramMaxLength.trim()),
  templates: eventOrder.map((eventCode) => {
    const templateId = (values.templates[eventCode] ?? '').trim();
    return { eventCode, templateId: templateId === '' ? null : templateId };
  }),
});

export const sameValues = (left: ConnectionFormValues, right: ConnectionFormValues): boolean =>
  left.appId === right.appId &&
  left.secretKey === right.secretKey &&
  left.refreshToken === right.refreshToken &&
  left.paramMaxLength === right.paramMaxLength &&
  Object.keys({ ...left.templates, ...right.templates }).every(
    (code) => (left.templates[code] ?? '') === (right.templates[code] ?? ''),
  );

export const withSection = (
  base: ConnectionFormValues,
  draft: ConnectionFormValues,
  section: SaveSection,
): ConnectionFormValues => {
  switch (section.kind) {
    case 'connection':
      return {
        ...base,
        appId: draft.appId,
        secretKey: draft.secretKey,
        refreshToken: draft.refreshToken,
        paramMaxLength: draft.paramMaxLength,
      };
    case 'event':
      return {
        ...base,
        templates: { ...base.templates, [section.code]: draft.templates[section.code] ?? '' },
      };
    case 'handover':
      return base;
  }
};

const keepEdited = <V>(draft: V, before: V, after: V): V => (draft === before ? after : draft);

export const rebaseValues = (
  draft: ConnectionFormValues,
  before: ConnectionFormValues,
  after: ConnectionFormValues,
  saved: SaveSection,
): ConnectionFormValues =>
  withSection(
    {
      appId: keepEdited(draft.appId, before.appId, after.appId),
      secretKey: keepEdited(draft.secretKey, before.secretKey, after.secretKey),
      refreshToken: keepEdited(draft.refreshToken, before.refreshToken, after.refreshToken),
      paramMaxLength: keepEdited(draft.paramMaxLength, before.paramMaxLength, after.paramMaxLength),
      templates: Object.fromEntries(
        Object.entries(after.templates).map(([code, value]) => [
          code,
          keepEdited(draft.templates[code] ?? '', before.templates[code] ?? '', value),
        ]),
      ),
    },
    after,
    saved,
  );
