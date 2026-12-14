const SCALE = 1e6;

export const poOverQty = (receivedQty: number, openPoQty: number): number =>
  Math.max(0, (Math.round(receivedQty * SCALE) - Math.round(openPoQty * SCALE)) / SCALE);

export const receivingOverQty = (lot: {
  statusCode: string;
  receivedQty: number;
  openPoQty: number;
}): number => (lot.statusCode === 'RECEIVING' ? poOverQty(lot.receivedQty, lot.openPoQty) : 0);
