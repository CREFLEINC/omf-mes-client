import { messages } from '@omf-mes/i18n';

import { LevelChip } from '../inspection-level/history-table';
import { useItemInspectionLevel } from '../inspection-level/queries';

const t = messages.inspectionStandard.itemLevel;

export interface ItemLevelFactProps {
  itemId: number;
}

export const ItemLevelFact = ({ itemId }: ItemLevelFactProps) => {
  const level = useItemInspectionLevel(itemId);
  const row = level.data ?? null;

  return (
    <span className="inspection-standard-item-level">
      {level.isPending ? (
        <span>…</span>
      ) : level.isError ? (
        <span>{t.loadFailed}</span>
      ) : row === null ? (
        <span>{t.unset}</span>
      ) : (
        <LevelChip code={row.inspectionLevelCode} />
      )}
    </span>
  );
};
