import type { SendContentSummary } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { IntegrationMessageRow } from './types';

const t = messages.integrationSync.sendContent;

export type SendContentKind = 'receipt' | 'issue' | 'move';

const MOVE_INTERFACE = 'IF-MAT-MOVE-SEND';
const MOVE_DAY_TARGET = 'MOVE_DAY';
const DAY_BUNDLE_TARGET = 'ERP_DAY_DOCUMENT';
const PENDING = 'PENDING';
const DAY_BUNDLED_INTERFACES: ReadonlySet<string> = new Set([
  'IF-WO-CLOSE-SEND',
  'IF-OTHER-ISSUE-SEND',
  MOVE_INTERFACE,
]);

const KIND_OF_INTERFACE: Readonly<Record<string, SendContentKind>> = {
  'IF-WO-CLOSE-SEND': 'receipt',
  'IF-OTHER-ISSUE-SEND': 'issue',
};

export const SEND_CONTENT_PAGE_SIZES = [10, 20] as const;
export type SendContentPageSize = (typeof SEND_CONTENT_PAGE_SIZES)[number];
export const SEND_CONTENT_PAGE_MAX: SendContentPageSize = 20;

export type MessageRowWithContent = IntegrationMessageRow & {
  sendContent?: SendContentSummary | null;
  heldPlantCodes?: string[];
};

export const sendContentKindOf = (
  interfaceCode: string | null | undefined,
  targetTypeCode?: string | null,
): SendContentKind | null => {
  if (interfaceCode === MOVE_INTERFACE)
    return targetTypeCode === MOVE_DAY_TARGET || targetTypeCode === DAY_BUNDLE_TARGET
      ? 'move'
      : null;
  return (interfaceCode == null ? undefined : KIND_OF_INTERFACE[interfaceCode]) ?? null;
};

export const sendsByDayBundle = (interfaceCode: string | null | undefined): boolean =>
  interfaceCode != null && DAY_BUNDLED_INTERFACES.has(interfaceCode);

export const isDayBundle = (row: { targetTypeCode: string }): boolean =>
  row.targetTypeCode === DAY_BUNDLE_TARGET;

type DayBundleSource = Pick<
  IntegrationMessageRow,
  'interfaceCode' | 'targetTypeCode' | 'statusCode' | 'dayMessageIds'
>;

export const waitsForDayBundle = (row: DayBundleSource): boolean =>
  row.dayMessageIds !== undefined &&
  row.statusCode === PENDING &&
  sendsByDayBundle(row.interfaceCode) &&
  row.targetTypeCode !== DAY_BUNDLE_TARGET &&
  row.targetTypeCode !== MOVE_DAY_TARGET;

export const sendStateText = (content: SendContentSummary): string => {
  const state = t.states[content.stateCode];
  return content.isCancellation ? t.cancellation(state) : state;
};

export const warehousesText = (codes: readonly string[]): string => codes.join(', ');

export const quantityText = (value: number): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 }).format(value);
