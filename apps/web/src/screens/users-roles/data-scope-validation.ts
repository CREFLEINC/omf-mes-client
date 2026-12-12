import { messages } from '@omf-mes/i18n';

import { duplicateKeyOf, type DataScopeDraft } from './data-scope-draft';

const t = messages.usersRoles.actionReasons;

export type DataScopeBlockReason = 'targetRequired' | 'duplicatePair';

export const dataScopeBlockReason = (
  draft: DataScopeDraft,
  others: readonly DataScopeDraft[],
): DataScopeBlockReason | null => {
  if (draft.businessUnitId === '' && draft.plantId === '') return 'targetRequired';

  const key = duplicateKeyOf(draft);
  const isDuplicate = others.some(
    (other) => other.draftId !== draft.draftId && duplicateKeyOf(other) === key,
  );

  return isDuplicate ? 'duplicatePair' : null;
};

export const dataScopeBlockMessage = (reason: DataScopeBlockReason): string =>
  reason === 'targetRequired' ? t.dataScopeTargetRequired : t.dataScopeDuplicate;
