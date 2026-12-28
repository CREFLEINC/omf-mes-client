export const matchingItemsOf = <Row extends { itemCode: string; itemName: string }>(
  rows: readonly Row[],
  term: string,
): Row[] => {
  const wanted = term.trim().toLowerCase();

  return rows.filter(
    ({ itemCode, itemName }) =>
      itemCode.toLowerCase().includes(wanted) || itemName.toLowerCase().includes(wanted),
  );
};
