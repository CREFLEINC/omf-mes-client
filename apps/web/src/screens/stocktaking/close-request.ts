import type { components } from '@omf-mes/api-client';

import { toBusinessDate } from './line-replace-request';

type InventoryCountClose = components['schemas']['InventoryCountClose'];

export const toCountClose = (now: Date): InventoryCountClose => ({
  businessDate: toBusinessDate(now),
});
