import type { MaterialPackage } from '@omf-mes/api-client';
import { formatQty as formatPackQty, roundQty as tidy } from '@omf-mes/domain';
import { messages, packageUnitLabel } from '@omf-mes/i18n';

export { formatPackQty, tidy };

const t = messages.materialPicking.pack;

export interface PackageUnit {
  unitName: string;
  qtyPerPackage: number;
}

export type EntryUnit = 'base' | 'package';

export const BASE_UNIT: EntryUnit = 'base';

export const packageUnitOf = (pkg: MaterialPackage | null | undefined): PackageUnit | null => {
  if (pkg === null || pkg === undefined || !(pkg.qtyPerPackage > 0)) {
    return null;
  }

  return { unitName: packageUnitLabel(pkg), qtyPerPackage: pkg.qtyPerPackage };
};

export const defaultPackageUnitOf = (
  pkg: { uomId: number; qtyPerPackage: number } | null | undefined,
  uomCodeOf: (uomId: number) => string,
): PackageUnit | null => {
  if (pkg === null || pkg === undefined) return null;
  const unitName = uomCodeOf(pkg.uomId);

  return unitName === '' ? null : { unitName, qtyPerPackage: tidy(pkg.qtyPerPackage) };
};

export const packagesToBase = (count: number, unit: PackageUnit): number =>
  tidy(count * unit.qtyPerPackage);

export const wholePackagesOf = (qty: number, unit: PackageUnit): number =>
  Math.floor(tidy(qty / unit.qtyPerPackage));

export interface Progress {
  done: string;
  total: string;
  unitName: string;
}

export const countedUnitOf = (
  unit: PackageUnit | null,
  qtys: readonly number[],
): PackageUnit | null =>
  unit !== null && qtys.every((qty) => Number.isInteger(tidy(qty / unit.qtyPerPackage)))
    ? unit
    : null;

export const progressOf = (
  done: number,
  total: number,
  uom: string,
  unit: PackageUnit | null,
): Progress => {
  const counted = countedUnitOf(unit, [done, total]);
  const countOf = (qty: number): string =>
    formatPackQty(counted === null ? qty : wholePackagesOf(qty, counted));

  return {
    done: countOf(done),
    total: countOf(total),
    unitName: counted === null ? uom : counted.unitName,
  };
};

export const packageText = (qty: number, unit: PackageUnit, uom: string): string => {
  const whole = wholePackagesOf(qty, unit);
  const loose = tidy(qty - whole * unit.qtyPerPackage);

  if (whole === 0) {
    return t.looseOnly(formatPackQty(loose), uom);
  }

  return loose === 0
    ? t.count(formatPackQty(whole), unit.unitName)
    : t.countWithLoose(formatPackQty(whole), unit.unitName, formatPackQty(loose), uom);
};

export const qtyText = (qty: number, uom: string, unit: PackageUnit | null): string =>
  unit === null
    ? t.qty(formatPackQty(qty), uom)
    : t.qtyWithPackages(formatPackQty(qty), uom, packageText(qty, unit, uom));

export const enteredText = (
  entered: number,
  entryUnit: EntryUnit,
  uom: string,
  unit: PackageUnit | null,
): string =>
  entryUnit === 'package' && unit !== null
    ? t.count(formatPackQty(entered), unit.unitName)
    : t.qty(formatPackQty(entered), uom);

export const conversionText = (count: number, unit: PackageUnit, uom: string): string =>
  t.conversion(
    t.count(formatPackQty(count), unit.unitName),
    formatPackQty(packagesToBase(count, unit)),
    uom,
  );

export type PackageQtyProblem =
  'notNumber' | 'notPositive' | 'notInteger' | 'overPackages' | 'overPlanned';

export interface PackageQtyCheck {
  baseQty: number;
  problem: PackageQtyProblem | null;
}

export const checkEntry = (input: {
  text: string;
  entryUnit: EntryUnit;
  unit: PackageUnit | null;
  remaining: number;
  stock: number | null;
}): PackageQtyCheck => {
  const trimmed = input.text.trim();
  const value = Number(trimmed);

  if (trimmed === '' || !Number.isFinite(value)) {
    return { baseQty: 0, problem: 'notNumber' };
  }

  if (value <= 0) {
    return { baseQty: 0, problem: 'notPositive' };
  }

  const byPackage = input.entryUnit === 'package' && input.unit !== null;

  if (byPackage && !Number.isInteger(value)) {
    return { baseQty: 0, problem: 'notInteger' };
  }

  const baseQty = byPackage && input.unit !== null ? packagesToBase(value, input.unit) : value;

  if (
    byPackage &&
    input.unit !== null &&
    input.stock !== null &&
    value > wholePackagesOf(input.stock, input.unit)
  ) {
    return { baseQty, problem: 'overPackages' };
  }

  return { baseQty, problem: baseQty > input.remaining ? 'overPlanned' : null };
};

export const exceedsStock = (baseQty: number, stock: number | null): boolean =>
  stock !== null && baseQty > stock;
