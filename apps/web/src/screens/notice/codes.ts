import { messages } from '@omf-mes/i18n';

import { type StatusWord, statusWord } from '../../patterns/status-words';

const t = messages.notice;

export const STATUS_CODES = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'CLOSED'] as const;

export type StatusCode = (typeof STATUS_CODES)[number];

const isStatusCode = (value: string): value is StatusCode =>
  (STATUS_CODES as readonly string[]).includes(value);

export const statusLabel = (code: string): string => (isStatusCode(code) ? t.status[code] : code);

export const STATUS_WORDS: Record<StatusCode, StatusWord> = {
  DRAFT: 'Draft',
  SCHEDULED: 'Planned',
  PUBLISHED: 'Live',
  CLOSED: 'Closed',
};

export const statusWordOf = (code: string): string =>
  statusWord(STATUS_WORDS, code, statusLabel(code));

export const statusTone = (code: string): 'success' | 'info' | 'idle' => {
  if (code === 'PUBLISHED') return 'success';
  if (code === 'SCHEDULED') return 'info';

  return 'idle';
};

export const SCOPE_CODES = [
  'COMPANY',
  'WORK_ORDER',
  'BUSINESS_UNIT',
  'EQUIPMENT_GROUP',
  'WORK_SHIFT',
] as const;

export type ScopeCode = (typeof SCOPE_CODES)[number];

const isScopeCode = (value: string): value is ScopeCode =>
  (SCOPE_CODES as readonly string[]).includes(value);

export const scopeLabel = (code: string): string => (isScopeCode(code) ? t.scope[code] : code);

export const SUPPORTED_SCOPES: readonly ScopeCode[] = ['COMPANY', 'WORK_ORDER'];

export const isSupportedScope = (code: string): boolean =>
  (SUPPORTED_SCOPES as readonly string[]).includes(code);

export const needsWorkOrder = (code: string): boolean => code === 'WORK_ORDER';

export const isEditable = (statusCode: string): boolean => statusCode === 'DRAFT';

export const isPublishable = (statusCode: string): boolean => statusCode === 'DRAFT';

export const isClosable = (statusCode: string): boolean =>
  statusCode === 'SCHEDULED' || statusCode === 'PUBLISHED';
