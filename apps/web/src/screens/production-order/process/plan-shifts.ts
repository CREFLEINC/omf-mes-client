import { activeLocale, messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { runRequest } from '../../../patterns/request';
import { useShifts } from '../../shift-management/queries';

export interface PlanShift {
  id: number;
  plantId: number;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  processTypeCode: string | null;
  breaks?: readonly { breakName: string; startTime: string; endTime: string }[];
}

/** 교대에는 베트남어 이름 칸이 없어 표준 코드(DAY·NIGHT)만 화면 언어로 바꾸고, 나머지는 등록 이름을 쓴다(omf-all-around#501). */
export const shiftLabel = (shift: { shiftCode: string; shiftName: string }): string =>
  activeLocale() === 'ko'
    ? shift.shiftName
    : (messages.erpWoPlanning.shifts.byCode[shift.shiftCode] ?? shift.shiftName);

const labelOf = (
  shifts: readonly { shiftId: number; shiftCode: string; shiftName: string }[] | undefined,
  shiftId: string,
): string | undefined => {
  const shift = shifts?.find((entry) => String(entry.shiftId) === shiftId);
  return shift === undefined ? undefined : shiftLabel(shift);
};

const NO_SHIFTS: readonly PlanShift[] = [];
const NO_PROCESS_IDS: readonly number[] = [];

export const shiftsForProcessTypes = <Shift extends { processTypeCode: string | null }>(
  plantShifts: readonly Shift[],
  processTypeCodes: readonly string[],
): readonly Shift[] => {
  if (processTypeCodes.length === 0) return plantShifts;
  const typed = new Set(
    plantShifts.flatMap((shift) => (shift.processTypeCode === null ? [] : [shift.processTypeCode])),
  );
  const wanted = new Set(processTypeCodes);
  const commonWanted = processTypeCodes.some((code) => !typed.has(code));
  return plantShifts.filter((shift) =>
    shift.processTypeCode === null ? commonWanted : wanted.has(shift.processTypeCode),
  );
};

export const useProcessTypeById = () => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: ['plan-shifts', 'process-types'],
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const { items } = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/processes', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      );
      return new Map(items.map((process) => [process.processId, process.processTypeCode]));
    },
  });
};

export const usePlanShifts = () => {
  const query = useShifts('all');
  const processTypes = useProcessTypeById();
  const active = (query.data ?? [])
    .filter((shift) => shift.isActive)
    .map((shift): PlanShift => ({
      id: shift.shiftId,
      plantId: shift.plantId,
      code: shift.shiftCode,
      name: shiftLabel(shift),
      startTime: shift.startTime,
      endTime: shift.endTime,
      crossesMidnight: shift.crossesMidnight,
      processTypeCode: shift.processTypeCode ?? null,
      breaks: shift.breaks ?? [],
    }));
  const shiftsOf = (
    plantId: number | null | undefined,
    processIds: readonly number[] = NO_PROCESS_IDS,
  ): readonly PlanShift[] | undefined => {
    if (!query.isSuccess || plantId == null) return undefined;
    const plantShifts = active.filter((shift) => shift.plantId === plantId);
    if (processIds.length === 0 || processTypes.isError) return plantShifts;
    const typeOf = processTypes.data;
    if (typeOf === undefined) return undefined;
    return shiftsForProcessTypes(
      plantShifts,
      processIds.flatMap((processId) => {
        const code = typeOf.get(processId);
        return code === undefined ? [] : [code];
      }),
    );
  };
  const shiftName = (shiftId: string): string =>
    shiftId === ''
      ? ''
      : (labelOf(query.data, shiftId) ?? messages.erpWoPlanning.shifts.fallback(shiftId));
  const shiftStart = (shiftId: string): string | undefined =>
    shiftId === ''
      ? undefined
      : (query.data ?? []).find((shift) => String(shift.shiftId) === shiftId)?.startTime;
  return { isPending: query.isPending, isError: query.isError, shiftsOf, shiftName, shiftStart };
};

export const planProcessIdsOf = (
  operations: readonly { processId: number; mesManaged: boolean }[],
): number[] =>
  operations.flatMap((operation) => (operation.mesManaged ? [operation.processId] : []));

export const firstShiftId = (shifts: readonly PlanShift[] | undefined): string =>
  shifts?.[0] === undefined ? '' : String(shifts[0].id);

export const shiftOptions = (shifts: readonly PlanShift[] | undefined = NO_SHIFTS) =>
  shifts.map((shift) => ({ value: String(shift.id), label: shift.name }));

export const shiftOptionsKeeping = (
  shifts: readonly PlanShift[] | undefined,
  currentId: string,
  nameOf: (shiftId: string) => string,
) => {
  const options = shiftOptions(shifts);
  return currentId === '' || options.some((option) => option.value === currentId)
    ? options
    : [...options, { value: currentId, label: nameOf(currentId) }];
};

export const shiftHoursText = (shifts: readonly PlanShift[] | undefined = NO_SHIFTS): string =>
  [...shifts]
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((shift) => `${shift.name} ${shift.startTime.slice(0, 5)}~${shift.endTime.slice(0, 5)}`)
    .join(', ');

const seconds = (time: string): number => {
  const [hour = 0, minute = 0, second = 0] = time.split(':').map(Number);
  return hour * 3600 + minute * 60 + second;
};

export const shiftSeconds = (
  shift: Pick<PlanShift, 'startTime' | 'endTime' | 'crossesMidnight'>,
): number => {
  const span = seconds(shift.endTime) - seconds(shift.startTime);
  return shift.crossesMidnight || span <= 0 ? span + 86_400 : span;
};

export { breakSeconds } from '../../shift-management/shift-time';
