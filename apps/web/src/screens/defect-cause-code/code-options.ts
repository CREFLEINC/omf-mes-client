import { messages } from '@omf-mes/i18n';

import { type LookupSource, selectableLookupOptions } from '../../patterns/lookup-display';
import type { CodeFilters, CodeOption, HierarchyCode } from './types';

export const DEFAULT_CODE_FILTERS: CodeFilters = {
  q: '',
  includeInactive: false,
  inactiveOnly: false,
  processId: '',
  page: 1,
  size: 100,
};

export const PROVISIONAL_CATEGORY_CODES: readonly string[] = [];

const t = messages.defectCauseCode;

const optionLabel = (item: HierarchyCode): string => t.values.groupHeader(item.code, item.name);

export const selectableCategoryOptions = (
  candidates: readonly HierarchyCode[],
  selected: string,
  state: Pick<LookupSource, 'isError' | 'isLoading'>,
): CodeOption[] =>
  selectableLookupOptions(
    {
      entries: candidates.map((item) => ({
        value: String(item.id),
        label: optionLabel(item),
        isActive: item.isActive,
      })),
      ...state,
    },
    selected,
  );
