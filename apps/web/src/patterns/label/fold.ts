
export interface FoldedRows<T> {
  shown: T[];
  hidden: number;
}

export const foldRows = <T>(items: readonly T[], max: number): FoldedRows<T> => {
  if (max <= 0) return { shown: [], hidden: items.length };

  if (items.length <= max) return { shown: [...items], hidden: 0 };

  const shown = items.slice(0, max - 1);

  return { shown, hidden: items.length - shown.length };
};
