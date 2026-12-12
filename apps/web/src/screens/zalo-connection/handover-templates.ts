import { messages } from '@omf-mes/i18n';

import type { components } from '@omf-mes/api-client';

import type { SaveSection } from './types';

type HandoverTemplate = components['schemas']['ZaloConnection']['handoverTemplates'][number];
type ZaloConnectionForward = components['schemas']['ZaloConnection'];

const t = messages.zaloConnection.errors;

const TEMPLATE_ID = /^[A-Za-z0-9]{1,40}$/;

export type HandoverTemplateValues = Record<string, string>;

export const toHandoverValues = (
  connection: ZaloConnectionForward,
  order: readonly string[],
): HandoverTemplateValues => {
  const saved = new Map(
    (connection.handoverTemplates ?? []).map((item) => [item.alertTypeCode, item.templateId]),
  );
  return Object.fromEntries(order.map((code) => [code, saved.get(code) ?? '']));
};

export const validateHandover = (values: HandoverTemplateValues): Record<string, string> => {
  const errors: Record<string, string> = {};
  for (const [code, templateId] of Object.entries(values)) {
    const value = templateId.trim();
    if (value !== '' && !TEMPLATE_ID.test(value))
      errors[`handoverTemplates.${code}`] = t.templateId;
  }
  return errors;
};

export const toHandoverBody = (
  values: HandoverTemplateValues,
  order: readonly string[],
): HandoverTemplate[] =>
  order.map((alertTypeCode) => {
    const templateId = (values[alertTypeCode] ?? '').trim();
    return { alertTypeCode, templateId: templateId === '' ? null : templateId };
  });

export const sameHandover = (
  left: HandoverTemplateValues,
  right: HandoverTemplateValues,
): boolean =>
  Object.keys({ ...left, ...right }).every((code) => (left[code] ?? '') === (right[code] ?? ''));

export const withHandoverSection = (
  base: HandoverTemplateValues,
  draft: HandoverTemplateValues,
  section: SaveSection,
): HandoverTemplateValues =>
  section.kind === 'handover' ? { ...base, [section.code]: draft[section.code] ?? '' } : base;

export const rebaseHandover = (
  draft: HandoverTemplateValues,
  before: HandoverTemplateValues,
  after: HandoverTemplateValues,
  saved: SaveSection,
): HandoverTemplateValues =>
  withHandoverSection(
    Object.fromEntries(
      Object.entries(after).map(([code, value]) => [
        code,
        (draft[code] ?? '') === (before[code] ?? '') ? value : (draft[code] ?? ''),
      ]),
    ),
    after,
    saved,
  );
