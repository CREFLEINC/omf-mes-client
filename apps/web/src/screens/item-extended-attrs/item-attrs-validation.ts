import type { ErrorItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { toDecimalText } from './decimal-text';
import type { ItemAttrsFormValues } from './types';

const t = messages.itemExtendedAttrs.attrs.validation;

const CODE_MAX = 50;

const NON_NEGATIVE_INTEGER = /^\d+$/;

export const ITEM_ATTRS_FORM_FIELDS: readonly string[] = [
  'defaultLotStorageUomId',
  'defaultProductionLotSize',
  'defaultPackageUomId',
  'defaultPackageCount',
  'cartLoadQty',
  'shelfLifeDays',
  'inspectionRequired',
  'fifoPolicyCode',
  'negativeStockAllowed',
];

export const restatePackageError = (item: ErrorItem): string | undefined => {
  if (item.field !== 'defaultPackageUomId' && item.field !== 'defaultPackageCount')
    return undefined;
  if (item.code === 'PAIR') return t.packagePair;
  if (item.field === 'defaultPackageCount' && item.code === 'INVALID') return t.packageNotDivisible;
  return undefined;
};

const PLAIN_DECIMAL = /^(\d+)(?:\.(\d*))?$/;

const dividesToOneDecimal = (sizeText: string, count: number): boolean => {
  const match = PLAIN_DECIMAL.exec(sizeText) ?? PLAIN_DECIMAL.exec(toDecimalText(Number(sizeText)));

  if (match === null) return true;

  const [, intPart = '0', fracPart = ''] = match;
  const scaled = BigInt(`${intPart}${fracPart}`);
  const unit = BigInt(count) * 10n ** BigInt(fracPart.length);

  return (scaled * 10n) % unit === 0n;
};

export const validateItemAttrsForm = (values: ItemAttrsFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.fifoPolicyCode.trim() === '') {
    errors.fifoPolicyCode = t.required;
  } else if (values.fifoPolicyCode.trim().length > CODE_MAX) {
    errors.fifoPolicyCode = t.codeTooLong;
  }

  const defaultLotStorageUomId = values.defaultLotStorageUomId.trim();

  if (
    defaultLotStorageUomId !== '' &&
    (!NON_NEGATIVE_INTEGER.test(defaultLotStorageUomId) || Number(defaultLotStorageUomId) <= 0)
  ) {
    errors.defaultLotStorageUomId = t.defaultLotStorageUomInvalid;
  }

  const defaultProductionLotSize = values.defaultProductionLotSize.trim();

  if (defaultProductionLotSize !== '' && !Number.isFinite(Number(defaultProductionLotSize))) {
    errors.defaultProductionLotSize = t.defaultProductionLotSizeInvalid;
  }

  const packageUomId = values.defaultPackageUomId.trim();
  const packageCount = values.defaultPackageCount.trim();

  if ((packageUomId === '') !== (packageCount === '')) {
    if (packageUomId === '') errors.defaultPackageUomId = t.packagePair;
    else errors.defaultPackageCount = t.packagePair;
  } else if (packageCount !== '') {
    const count = Number(packageCount);
    const size = Number(defaultProductionLotSize);

    if (!NON_NEGATIVE_INTEGER.test(packageCount) || count < 1) {
      errors.defaultPackageCount = t.packageCountInvalid;
    } else if (
      defaultProductionLotSize !== '' &&
      Number.isFinite(size) &&
      !dividesToOneDecimal(defaultProductionLotSize, count)
    ) {
      errors.defaultPackageCount = t.packageNotDivisible;
    }
  }

  const cartLoadQty = values.cartLoadQty.trim();

  if (cartLoadQty !== '' && !(Number.isFinite(Number(cartLoadQty)) && Number(cartLoadQty) > 0)) {
    errors.cartLoadQty = t.cartLoadQtyInvalid;
  }

  if (values.shelfLifeManaged) {
    const shelfLifeDays = values.shelfLifeDays.trim();

    if (shelfLifeDays === '') {
      errors.shelfLifeDays = t.shelfLifeDaysRequired;
    } else if (!NON_NEGATIVE_INTEGER.test(shelfLifeDays)) {
      errors.shelfLifeDays = t.shelfLifeDaysInvalid;
    }
  }

  return errors;
};
