import {
  createCanvas,
  drawMatrixPlaceholder,
  drawText,
  mm,
  scaleFor,
  strokeRect,
  textWidth,
} from './label-canvas.mjs';

const PT = {
  type: 12,
  strongValue: 13,
  normal: 10,
  small: 9,
  caption: 8,
};

function fitScale(text, pt, available, floor = 2) {
  let scale = scaleFor(pt);

  while (scale > floor && textWidth(text, scale) > available) scale -= 1;

  return scale;
}

export function renderLotLabel(values) {
  const width = mm(80);
  const height = mm(30);
  const canvas = createCanvas(width, height);
  const pad = mm(2);

  strokeRect(canvas, 0, 0, width, height, 2);

  const matrixSize = mm(12);
  const matrixX = width - pad - matrixSize;
  drawMatrixPlaceholder(canvas, matrixX, pad + mm(1), matrixSize, values.seed ?? 1);

  const left = pad + mm(1.5);

  const wTop = matrixX - left - mm(2);
  const wBelow = width - left - pad;

  const rows = { head: 14, partNo: 48, partName: 90, qty: 122, lot: 164, date: 200 };

  const headText = `${values.type}  ${values.status}`;
  const partNoText = `PART NO.: ${values.partNo}`;
  const lotText = `LOT NO.: ${values.lotNo}`;
  const qtyText = `QTY: ${values.qty}`;
  const dateText = `MFG DT: ${values.mfgDt}`;

  const headScale = fitScale(headText, PT.normal, wTop);
  const partNoScale = fitScale(partNoText, PT.strongValue, wTop);
  const nameScale = fitScale(values.partName, PT.small, wTop);
  const qtyScale = fitScale(qtyText, PT.strongValue, wBelow);
  const lotScale = fitScale(lotText, PT.normal, wBelow);
  const capScale = fitScale(dateText, PT.caption, Math.round(wBelow / 2));

  drawText(canvas, headText, left, rows.head, headScale);
  drawText(canvas, partNoText, left, rows.partNo, partNoScale);
  drawText(canvas, values.partName, left, rows.partName, nameScale);
  drawText(canvas, qtyText, left, rows.qty, qtyScale);
  drawText(canvas, lotText, left, rows.lot, lotScale);
  drawText(canvas, dateText, left, rows.date, capScale);

  if (values.extra !== undefined) {
    drawText(canvas, values.extra, left + Math.round(wBelow / 2), rows.date, capScale);
  }

  return canvas;
}

export function renderLocationLabel(values) {
  const width = mm(100);
  const height = mm(60);
  const canvas = createCanvas(width, height);
  const pad = mm(3);
  const left = pad + mm(2);
  const qrSize = mm(21);
  const qrX = width - pad - qrSize;
  const textWidthAvailable = qrX - left - mm(3);
  const fullWidth = width - left - pad;

  const warehouseText = `WH: ${values.warehouse}`;
  const issueText = `ISSUE NO.: ${values.issueSeq}`;
  const issuedText = `ISSUED: ${values.issuedAt}`;

  strokeRect(canvas, 0, 0, width, height, 3);
  drawMatrixPlaceholder(canvas, qrX, mm(5), qrSize, values.seed ?? 1);

  drawText(
    canvas,
    warehouseText,
    left,
    mm(4),
    fitScale(warehouseText, PT.type, textWidthAvailable),
  );
  drawText(canvas, values.code, left, mm(13), fitScale(values.code, 28, textWidthAvailable));
  drawText(canvas, values.name, left, mm(30), fitScale(values.name, PT.strongValue, fullWidth));
  drawText(canvas, issueText, left, mm(40), fitScale(issueText, PT.normal, fullWidth));
  drawText(canvas, issuedText, left, mm(48), fitScale(issuedText, PT.small, fullWidth));

  return canvas;
}
