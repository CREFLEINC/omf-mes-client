import { handoverTypeName, useHandoverAlertTypes } from '../../patterns/handover-alert-types';
import type { EventEntry } from './lookups';

const NO_ENTRIES: EventEntry[] = [];

export const useHandoverEventEntries = (): EventEntry[] => {
  const types = useHandoverAlertTypes();
  return (
    types.data?.map((type) => ({
      value: type.alertTypeCode,
      label: handoverTypeName(type, type.alertTypeCode),
    })) ?? NO_ENTRIES
  );
};
