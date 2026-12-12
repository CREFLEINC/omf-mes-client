import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { ItemSelect } from '../../patterns/item-select';

const t = messages.oqcInspection.filters;

const ALL_ITEMS = [{ value: '', label: messages.iqcInspection.filters.all }];

interface ItemFilterFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export const ItemFilterField = ({ value, onChange }: ItemFilterFieldProps) => {
  const fieldId = useId();

  return (
    <div className="field-cell search-select-cell">
      <label className="field-label" htmlFor={fieldId}>
        {t.item}
      </label>
      <ItemSelect
        id={fieldId}
        includeInactive
        leadingOptions={ALL_ITEMS}
        value={value}
        placeholder={messages.iqcInspection.filters.all}
        onChange={onChange}
      />
    </div>
  );
};
