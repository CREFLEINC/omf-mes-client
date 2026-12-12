
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const isOrderOverdue = (
  order: { expectedReceiptDate?: string | null; openLineCount: number },
  today: string,
): boolean => {
  const due = order.expectedReceiptDate ?? null;
  if (due === null || !DATE_PATTERN.test(due) || !DATE_PATTERN.test(today)) return false;

  return due < today && order.openLineCount > 0;
};
