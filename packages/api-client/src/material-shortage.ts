export interface MaterialShortage {
  qty: number;
  date: string | null;
}

interface ShortageFields {
  shortageQty?: number;
  shortageDate?: string | null;
}

export const materialShortageOf = ({
  shortageQty = 0,
  shortageDate = null,
}: ShortageFields): MaterialShortage | null =>
  shortageQty > 0 ? { qty: shortageQty, date: shortageDate } : null;

const urgencyOf = (shortage: MaterialShortage | null): string => {
  if (shortage === null) return '2';

  return shortage.date === null ? '1' : `0${shortage.date}`;
};

export const shortagesFirst = <Row>(
  rows: readonly Row[],
  shortageOf: (row: Row) => MaterialShortage | null,
): Row[] =>
  rows
    .map((row) => ({ row, urgency: urgencyOf(shortageOf(row)) }))
    .sort((a, b) => (a.urgency < b.urgency ? -1 : a.urgency > b.urgency ? 1 : 0))
    .map(({ row }) => row);

export const shortageDay = (shortage: MaterialShortage): string => shortage.date?.slice(5) ?? '';
