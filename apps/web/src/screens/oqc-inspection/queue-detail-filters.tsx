import { messages } from '@omf-mes/i18n';

import {
  FilterMoreButton,
  HiddenFilterChips,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';
import { EMPTY_FILTERS, withDraft, type QueueFilters } from './filters';
import { QueueFilterBar } from './queue-filter-bar';
import { useItemNames } from './reference-lookup';

const t = messages.oqcInspection.queue.columns;
const more = messages.common.filterMore;

type ChipKey = 'itemId' | 'keyword';

const chipOf = (key: ChipKey, label: string, value: string): HiddenFilterChip<ChipKey> => ({
  key,
  label: `${label}: ${value}`,
  removeLabel: more.remove(label),
});

export interface QueueDetailFiltersProps {
  filters: QueueFilters;
  onApply: (next: QueueFilters) => void;
}

export const QueueDetailFilters = ({ filters, onApply }: QueueDetailFiltersProps) => {
  const fold = useFilterMore();
  const items = useItemNames([filters.itemId]);

  const chips: HiddenFilterChip<ChipKey>[] = [
    ...(filters.itemId === null ? [] : [chipOf('itemId', t.itemId, items.labelOf(filters.itemId))]),
    ...(filters.keyword === '' ? [] : [chipOf('keyword', t.inspectionRequestNo, filters.keyword)]),
  ];

  return (
    <>
      <div className="inspection-filter-more">
        <FilterMoreButton open={fold.isOpen} controlsId={fold.id} onToggle={fold.toggle} />
      </div>
      <div id={fold.id} className="inspection-detail-filters" hidden={!fold.isOpen}>
        <QueueFilterBar
          appliedFilters={filters}
          showPendingOnly={false}
          onSearch={(next) =>
            onApply(
              withDraft(filters, { ...next, overallJudgmentCode: filters.overallJudgmentCode }),
            )
          }
          onTogglePendingOnly={(next) =>
            onApply(withDraft(filters, { ...filters, pendingOnly: next }))
          }
          onReset={() => onApply(EMPTY_FILTERS)}
        />
      </div>
      <HiddenFilterChips
        open={fold.isOpen}
        chips={chips}
        onRemove={(key) =>
          onApply(key === 'itemId' ? { ...filters, itemId: null } : { ...filters, keyword: '' })
        }
      />
    </>
  );
};
