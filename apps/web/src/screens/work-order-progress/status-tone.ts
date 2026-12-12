import type { ChipStatus } from '@crefle/web-ui';

const STATUS_TONE: Record<string, ChipStatus> = {
  RELEASED: 'info',
  IN_PROGRESS: 'success',
  SUSPENDED: 'warning',
};

export const statusTone = (statusCode: string): ChipStatus => STATUS_TONE[statusCode] ?? 'idle';
