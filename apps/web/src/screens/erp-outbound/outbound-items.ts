import type { components } from '@omf-mes/api-client';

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

export const toOutboundItem = (setting: OutboundItemSettingRow): OutboundItem => ({
  outboundItemCode: setting.outboundItemCode,
  outboundItemName: setting.outboundItemName,
  enabled: setting.enabled,
  locked: setting.locked,
  interfaceCode: setting.interfaceCode ?? null,
  pendingCount: setting.pendingMessageCount,
  failedCount: setting.failedMessageCount ?? 0,
  sendTimingNote: setting.sendTimingNote ?? null,
});
