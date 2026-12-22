const QTY_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

export const qtyDisplay = (qty: number, uom: string): string => {
  const text = QTY_FORMAT.format(qty);

  return uom === '' ? text : `${text} ${uom}`;
};
