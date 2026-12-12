const ACRONYMS = new Set([
  'OK',
  'NG',
  'QC',
  'IQC',
  'PQC',
  'OQC',
  'ERP',
  'MES',
  'LOT',
  'WO',
  'PO',
  'SO',
  'BOM',
  'PM',
  'QR',
]);

const capitalize = (part: string): string => {
  const upper = part.toUpperCase();
  if (ACRONYMS.has(upper)) return upper;
  return upper.charAt(0) + part.slice(1).toLowerCase();
};

export const statusWords = (code: string | null | undefined): string => {
  if (code === null || code === undefined) return '';
  return code
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter((part) => part !== '')
    .map(capitalize)
    .join(' ');
};
