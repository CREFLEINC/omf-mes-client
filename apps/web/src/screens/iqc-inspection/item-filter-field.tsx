import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { useItemTypeOptions } from '../../patterns/item-picker/queries';
import { ItemSelect } from '../../patterns/item-select';

const t = messages.iqcInspection.filters;

const ALL_ITEMS = [{ value: '', label: t.all }];

const NO_EXCLUDED_TYPES: readonly string[] = [];

interface ItemFilterFieldProps {
  value: string;
  onChange: (value: string) => void;
  excludeItemTypeCodes?: readonly string[];
}

export const ItemFilterField = ({
  value,
  onChange,
  excludeItemTypeCodes = NO_EXCLUDED_TYPES,
}: ItemFilterFieldProps) => {
  const fieldId = useId();
  const types = useItemTypeOptions(excludeItemTypeCodes.length > 0);
  const joined =
    excludeItemTypeCodes.length === 0
      ? ''
      : (types.data
          ?.map((option) => option.code)
          .filter((code) => !excludeItemTypeCodes.includes(code))
          .join(',') ?? '');
  const typeCodes = joined === '' ? undefined : [joined];

  return (
    <div className="field-cell search-select-cell">
      <label className="field-label" htmlFor={fieldId}>
        {t.item}
      </label>
      <ItemSelect
        id={fieldId}
        includeInactive
        {...(typeCodes !== undefined ? { itemTypeCodes: typeCodes } : {})}
        leadingOptions={ALL_ITEMS}
        value={value}
        placeholder={t.all}
        onChange={onChange}
      />
    </div>
  );
};
