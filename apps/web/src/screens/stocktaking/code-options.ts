import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import type { SelectOption, StocktakingCodeKey } from './types';

export type CodeValueLists = Record<StocktakingCodeKey, readonly string[]>;

export type CodeOptionSets = Record<StocktakingCodeKey, SelectOption[]>;

export const PLACEHOLDER_STOCKTAKING_CODES: CodeValueLists = {
  countType: [],
  varianceReason: [],
};

export type CodeNames = Record<StocktakingCodeKey, ReadonlyMap<string, string>>;

const NO_NAMES: CodeNames = { countType: new Map(), varianceReason: new Map() };

const toOptions = (values: readonly string[], names: ReadonlyMap<string, string>): SelectOption[] =>
  values.map((code) => ({ value: code, label: names.get(code) ?? code }));

export const toCodeOptionSets = (
  values: CodeValueLists,
  names: CodeNames = NO_NAMES,
): CodeOptionSets => ({
  countType: toOptions(values.countType, names.countType),
  varianceReason: toOptions(values.varianceReason, names.varianceReason),
});

export const STOCKTAKING_CODE_GROUPS: Record<StocktakingCodeKey, string> = {
  countType: 'INVENTORY_COUNT_TYPE',
  varianceReason: 'VARIANCE_REASON',
};

interface CodeGroupList {
  values: string[];
  names: Map<string, string>;
}

const useCodeGroup = (key: StocktakingCodeKey) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['stocktaking-lookups', 'code-values', STOCKTAKING_CODE_GROUPS[key]],
    queryFn: async ({ signal }): Promise<CodeGroupList> => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode: STOCKTAKING_CODE_GROUPS[key],
              includeInactive: true,
              size: 100,
            },
          },
          signal,
        }),
      );

      return {
        values: data.items.filter((item) => item.isActive).map((item) => item.code),
        names: new Map(data.items.map((item) => [item.code, masterName(item, item.codeName)])),
      };
    },
  });
};

export interface StocktakingCodeLists {
  values: CodeValueLists;
  names: CodeNames;
}

export const useStocktakingCodeLists = (): StocktakingCodeLists => {
  const countType = useCodeGroup('countType');
  const varianceReason = useCodeGroup('varianceReason');

  return {
    values: {
      countType: countType.data?.values ?? PLACEHOLDER_STOCKTAKING_CODES.countType,
      varianceReason: varianceReason.data?.values ?? PLACEHOLDER_STOCKTAKING_CODES.varianceReason,
    },
    names: {
      countType: countType.data?.names ?? NO_NAMES.countType,
      varianceReason: varianceReason.data?.names ?? NO_NAMES.varianceReason,
    },
  };
};

export const codeNameOf = (names: ReadonlyMap<string, string>, code: string): string =>
  names.get(code) ?? code;

export const isCountTypeListPending = (sets: CodeOptionSets): boolean =>
  sets.countType.length === 0;

export const isVarianceReasonListPending = (sets: CodeOptionSets): boolean =>
  sets.varianceReason.length === 0;

export const codePlaceholder = (label: string, options: readonly SelectOption[]): string =>
  options.length === 0
    ? messages.pendingCode.placeholder
    : messages.screenPatterns.referencePicker.select(label);
