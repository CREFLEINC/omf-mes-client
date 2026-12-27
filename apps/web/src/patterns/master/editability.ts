import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

export type Editability = components['schemas']['Editability'];

export const codeLockMessage = (editability: Editability): string | null => {
  if (editability.codeEditable) return null;

  const t = messages.editability;

  switch (editability.reason) {
    case 'REFERENCED':
      return t.referenced(
        editability.referenceCount ?? null,
        editability.referenceCountCapped === true,
      );
    case 'NOT_COUNTABLE':
      return t.notCountable(null);
    case 'RECEIVED_FROM_ERP':
      return t.receivedFromErp(null);
    case 'LABEL_ISSUED':
      return t.labelIssued(null);
    case 'SYSTEM_OWNED':
      return t.systemOwned(null);
    case 'AUTO_ISSUED':
      return t.autoIssued(null);
    case 'EDITABLE':
      return t.locked;
  }
};
