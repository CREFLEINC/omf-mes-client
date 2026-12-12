import type { ChipStatus } from '@crefle/web-ui';

export const qualityTone = (code: string): ChipStatus => {
  if (code === 'NORMAL') return 'success';
  if (code === 'INSPECTION_PENDING') return 'warning';
  if (code === 'DEFECTIVE') return 'error';
  return 'idle';
};

export const inventoryTone = (code: string): ChipStatus => {
  if (code === 'AVAILABLE') return 'success';
  if (code === 'ON_HOLD') return 'warning';
  if (code === 'BLOCKED') return 'error';
  if (code === 'IN_TRANSIT') return 'info';
  return 'idle';
};
