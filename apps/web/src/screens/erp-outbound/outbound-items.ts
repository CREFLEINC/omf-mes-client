import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

export const OUTBOUND_DIRECTION = 'OUTBOUND' as const;

export const MESSAGE_STATUS = { pending: 'PENDING', failed: 'FAILED' } as const;
export type CountedStatus = (typeof MESSAGE_STATUS)[keyof typeof MESSAGE_STATUS];

export type OutboundItemSettingRow = components['schemas']['OutboundItemSetting'] & {
  interfaceCode?: string | null;
  failedMessageCount?: number;
};

export interface OutboundItem {
  outboundItemCode: string;
  outboundItemName: string;
  enabled: boolean;
  locked: boolean;
  interfaceCode: string | null;
  pendingCount: number;
  failedCount: number;
  sendTimingNote: string | null;
}

export const UNSENT_RETURNS_CODE = 'UNSENT_RETURNS';

export const UNSENT_RETURNS_ITEM: OutboundItem = {
  outboundItemCode: UNSENT_RETURNS_CODE,
  outboundItemName: messages.erpOutbound.unsent.title,
  enabled: false,
  locked: false,
  interfaceCode: null,
  pendingCount: 0,
  failedCount: 0,
  sendTimingNote: messages.erpOutbound.unsent.timing,
};

export const toOutboundItem = (setting: OutboundItemSettingRow): OutboundItem => ({
  outboundItemCode: setting.outboundItemCode,
  outboundItemName:
    messages.erpOutbound.itemNames[setting.outboundItemCode] ?? setting.outboundItemName,
  enabled: setting.enabled,
  locked: setting.locked,
  interfaceCode: setting.interfaceCode ?? null,
  pendingCount: setting.pendingMessageCount,
  failedCount: setting.failedMessageCount ?? 0,
  sendTimingNote:
    setting.sendTimingNote == null
      ? null
      : (messages.erpOutbound.itemNotes[setting.outboundItemCode] ?? setting.sendTimingNote),
});
