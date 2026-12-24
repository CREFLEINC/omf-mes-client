import { packageUnitLabel } from '@omf-mes/i18n';
export const qtyText = (qty: number, uomCode: string): string =>
  `${qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 })} ${uomCode}`;

export const qtyNumber = (qty: number): string =>
  qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 });

export const packageUnitOf = (pkg: { uomCode: string; uomName?: string | null }): string =>
  packageUnitLabel(pkg);
