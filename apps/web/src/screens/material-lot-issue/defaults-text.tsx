import { messages } from '@omf-mes/i18n';

import type { UomOption } from '../../patterns/material-lot-batch';
import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import type { Pair } from './types';

const tp = messages.materialLotIssue.precreate;

export const storageText = (
  storage: { uomId: number; qtyPerPackage: number | null } | null | undefined,
  uoms: readonly UomOption[] | undefined,
  baseUomCode: string,
): string | null => {
  if (storage === null || storage === undefined) return null;
  const found = uoms?.find((row) => row.uomId === storage.uomId);
  const unit =
    found === undefined ? '' : found.uomName.trim() === '' ? found.uomCode : found.uomName;
  return storage.qtyPerPackage === null
    ? unit
    : `${unit} ${formatBaseQty(storage.qtyPerPackage, baseUomCode)}`;
};

export const pairDefaultLine = (
  pair: Pick<Pair, 'defaultsStatus' | 'lotDefaults' | 'item'>,
  withPackageQty = false,
): { text: string; isMissing: boolean } => {
  if (pair.defaultsStatus === 'NO_CONVERSION') return { text: tp.noConversion, isMissing: true };
  const defaults = pair.lotDefaults;
  if (pair.defaultsStatus === 'NO_DEFAULT' || defaults === null) {
    return { text: tp.noDefault, isMissing: true };
  }
  const qty = formatBaseQty(defaults.lotQty, pair.item.baseUomCode);
  if (defaults.packageCount === null || defaults.packageUomCode === null) {
    return { text: tp.defaultUnpackaged(qty), isMissing: false };
  }
  const per = Math.round((defaults.lotQty / defaults.packageCount) * 1e6) / 1e6;
  if (withPackageQty) {
    const pkg = `${defaults.packageUomCode} ${formatQty(defaults.packageCount)} × ${formatBaseQty(per, pair.item.baseUomCode)}`;
    return { text: tp.headPackaged(qty, pkg), isMissing: false };
  }
  const pkg = `${defaults.packageUomCode} ${formatQty(defaults.packageCount)}`;
  return { text: tp.defaultPackaged(qty, pkg), isMissing: false };
};

export const pairDefaultCells = (
  pair: Pick<Pair, 'defaultsStatus' | 'lotDefaults' | 'item'>,
): { lotSize: string; packageQty: string; isMissing: boolean } => {
  const defaults = pair.lotDefaults;
  if (pair.defaultsStatus === 'NO_CONVERSION') {
    return { lotSize: tp.noConversion, packageQty: '—', isMissing: true };
  }
  if (pair.defaultsStatus === 'NO_DEFAULT' || defaults === null) {
    return { lotSize: tp.noDefault, packageQty: '—', isMissing: true };
  }
  const lotSize = formatQty(defaults.lotQty);
  const packageQty =
    defaults.packageCount === null || defaults.packageUomCode === null
      ? tp.noPackage
      : `${formatQty(defaults.packageCount)} ${defaults.packageUomCode}`;
  return { lotSize, packageQty, isMissing: false };
};

export const PairDefaultsText = ({
  pair,
  withPackageQty = false,
}: {
  pair: Pick<Pair, 'defaultsStatus' | 'lotDefaults' | 'item'>;
  withPackageQty?: boolean;
}) => {
  const line = pairDefaultLine(pair, withPackageQty);
  return <span className={line.isMissing ? 'mlot-issue-bad' : undefined}>{line.text}</span>;
};
