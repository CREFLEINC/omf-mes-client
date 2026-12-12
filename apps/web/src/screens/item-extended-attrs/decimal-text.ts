
const EXPONENT_NOTATION = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/i;

export const toDecimalText = (value: number): string => {
  const text = String(value);
  const match = EXPONENT_NOTATION.exec(text);

  if (match === null) return text;

  const [, sign = '', intPart = '', fracPart = '', exponentText = '0'] = match;
  const digits = `${intPart}${fracPart}`;
  const pointAt = intPart.length + Number(exponentText);

  if (pointAt <= 0) return `${sign}0.${'0'.repeat(-pointAt)}${digits}`;

  if (pointAt >= digits.length) return `${sign}${digits}${'0'.repeat(pointAt - digits.length)}`;

  return `${sign}${digits.slice(0, pointAt)}.${digits.slice(pointAt)}`;
};
