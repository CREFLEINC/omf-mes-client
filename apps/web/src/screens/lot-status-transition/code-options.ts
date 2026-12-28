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

const NOT_ACCEPTED_REASONS = [
  'LOT_UNREGISTERED',
  'DISPOSITION_RETURN',
  'DISPOSITION_SCRAP',
  'REGISTRATION_CANCELLED',
];
/** 바꿀 상태마다 고를 수 있는 해제 사유(omf-all-around#534). 여기 없는 사유는 공통이라 모든 상태에 보인다. */
const RELEASE_REASONS_BY_TARGET: Readonly<Record<string, readonly string[]>> = {
  NORMAL: ['RETEST_PASS', 'DISPOSITION_NORMAL', 'CONCESSION_APPROVED'],
  DEFECTIVE: ['RETEST_FAIL', ...NOT_ACCEPTED_REASONS],
  INSPECTION_PENDING: NOT_ACCEPTED_REASONS,
};
const STATUS_BOUND_REASONS = new Set(Object.values(RELEASE_REASONS_BY_TARGET).flat());

export const releaseReasonsFor = (
  options: readonly ReasonOption[],
  targetLotStatusCode: string,
): ReasonOption[] =>
  options.filter(
    ({ value }) =>
      !STATUS_BOUND_REASONS.has(value) ||
      (RELEASE_REASONS_BY_TARGET[targetLotStatusCode]?.includes(value) ?? false),
  );
