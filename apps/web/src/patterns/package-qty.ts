
export interface PackageQty {
  uomCode: string;
  uomName?: string | null;
  count: number;
  qtyPerPackage: number;
}

const PRECISION = 1e6;

export const formatQty = (qty: number): string =>
  qty.toLocaleString('ko-KR', { maximumFractionDigits: 6 });

export const packageProduct = (count: number, qtyPerPackage: number): number =>
  Math.round(count * qtyPerPackage * PRECISION) / PRECISION;

export const matchesPackage = (lotQty: number, pkg: PackageQty | null): boolean =>
  pkg === null ||
  Math.round(lotQty * PRECISION) / PRECISION === packageProduct(pkg.count, pkg.qtyPerPackage);

export const packageUnitName = (pkg: Pick<PackageQty, 'uomCode' | 'uomName'>): string => {
  const name = pkg.uomName?.trim() ?? '';

  return name === '' ? pkg.uomCode : name;
};

export const formatPackage = (pkg: PackageQty | null): string | null =>
  pkg === null
    ? null
    : `${packageUnitName(pkg)} ${formatQty(pkg.count)} × ${formatQty(pkg.qtyPerPackage)}`;

export const formatBaseQty = (qty: number, uomCode: string | null): string =>
  uomCode === null || uomCode === '' ? formatQty(qty) : `${formatQty(qty)} ${uomCode}`;

export const formatPackageQty = (
  lotQty: number,
  uomCode: string | null,
  pkg: PackageQty | null,
): string => {
  const base = formatBaseQty(lotQty, uomCode);
  const packaged = formatPackage(pkg);

  return packaged === null ? base : `${packaged} = ${base}`;
};

export const parseQtyInput = (value: string): number | null => {
  const trimmed = value.replace(/,/g, '').trim();

  if (trimmed === '') return null;

  const parsed = Number(trimmed);

  return Number.isFinite(parsed) ? parsed : null;
};

export const isCountUom = (uomCode: string | null): boolean => uomCode === 'EA';
