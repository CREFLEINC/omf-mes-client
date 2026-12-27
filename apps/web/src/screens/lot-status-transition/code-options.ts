import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { masterName } from '../../patterns/master-name';

export const LOT_HOLD_REASON_GROUP = 'LOT_HOLD_REASON';
export const LOT_HOLD_RELEASE_REASON_GROUP = 'LOT_HOLD_RELEASE_REASON';
export type LotHoldReasonGroup =
  typeof LOT_HOLD_REASON_GROUP | typeof LOT_HOLD_RELEASE_REASON_GROUP;

export interface ReasonOption {
  value: string;
  label: string;
}

export interface ReasonOptions {
  options: ReasonOption[];
  isPending: boolean;
  isError: boolean;
  unavailableReason: string | undefined;
}

const labelOf = (value: {
  code: string;
  codeName: string;
  nameKo?: string | null;
  nameVi?: string | null;
}): string => masterName(value, value.codeName.trim() || value.code);

export const useLotHoldReasonOptions = (group: LotHoldReasonGroup): ReasonOptions => {
  const { client } = useApiClient();
  const t = messages.lotStatusTransition.reason;
  const query = useQuery({
    queryKey: ['lot-status-transition-lookups', 'code-values', group] as const,
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, { codeGroupCode: group });

      return {
        options: [...data.items]
          .filter((value) => value.isActive && value.code.trim() !== '')
          .sort((left, right) => left.displayOrder - right.displayOrder)
          .map((value) => ({ value: value.code.trim(), label: labelOf(value) })),
        truncated: data.page.total > data.items.length,
      };
    },
  });

  const options = query.data?.options ?? [];
  const unavailableReason = query.isError
    ? t.failed
    : query.isPending
      ? t.pending
      : query.data?.truncated === true
        ? t.truncated
        : options.length === 0
          ? t.empty
          : undefined;

  return { options, isPending: query.isPending, isError: query.isError, unavailableReason };
};

export const isKnownReason = (options: readonly ReasonOption[], code: string): boolean =>
  options.some((option) => option.value === code);
