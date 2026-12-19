export interface ItemGroup<T> {
  itemId: number;
  rows: T[];
}

export const groupByItem = <T extends { itemId: number }>(rows: readonly T[]): ItemGroup<T>[] => {
  const groups = new Map<number, T[]>();
  for (const row of rows) {
    const found = groups.get(row.itemId);
    if (found === undefined) groups.set(row.itemId, [row]);
    else found.push(row);
  }
  return [...groups].map(([itemId, grouped]) => ({ itemId, rows: grouped }));
};

export type UnitTotal =
  | { kind: 'sum'; qty: number; uom: string }
  | { kind: 'mixed' }
  | { kind: 'none' };

export const sumByUnit = (entries: readonly { qty: number | null; uom: string }[]): UnitTotal => {
  const known = entries.filter(
    (entry): entry is { qty: number; uom: string } => entry.qty !== null,
  );
  const first = known[0];
  if (first === undefined) return { kind: 'none' };
  if (known.some((entry) => entry.uom !== first.uom)) return { kind: 'mixed' };
  const qty = known.reduce((sum, entry) => sum + entry.qty, 0);
  return { kind: 'sum', qty: Number(qty.toFixed(6)), uom: first.uom };
};
