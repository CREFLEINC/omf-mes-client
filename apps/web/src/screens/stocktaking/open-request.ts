import type { components } from '@omf-mes/api-client';

type InventoryCountCreate = components['schemas']['InventoryCountCreate'];

export interface OpenDraft {
  countType: string;
  warehouse: string;
  plannedDate: string;
  blindCount: boolean;
}

export const EMPTY_OPEN_DRAFT: OpenDraft = {
  countType: '',
  warehouse: '',
  plannedDate: '',
  blindCount: false,
};

export const hasAnyOpenDraftValue = (draft: OpenDraft): boolean =>
  draft.countType.trim() !== '' ||
  draft.warehouse !== '' ||
  draft.plannedDate !== '' ||
  draft.blindCount;

export const toCountCreate = (draft: OpenDraft): InventoryCountCreate => ({
  countTypeCode: draft.countType.trim(),
  warehouseId: Number(draft.warehouse),
  plannedDate: draft.plannedDate,
  blindCount: draft.blindCount,
});
