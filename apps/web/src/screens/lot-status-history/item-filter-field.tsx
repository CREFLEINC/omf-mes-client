import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { ItemSelect } from '../../patterns/item-select';
import { lookupDisplayLabelWithInactive, type LookupSource } from '../../patterns/lookup-display';
import { useItemNameSources } from './reference-options';

const t = messages.lotStatusHistory;

interface ItemFilterFieldProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
}

export const ItemFilterField = ({
  value,
  onChange,
  label: fieldLabel,
  disabled,
}: ItemFilterFieldProps) => {
  const fieldId = useId();
  const itemId = value === '' ? null : Number(value);
  const names = useItemNameSources(itemId === null ? [] : [itemId]);
  const source: LookupSource = (itemId === null ? undefined : names.get(itemId)) ?? {
    entries: [],
    isError: false,
    isLoading: true,
  };
  const label = itemId === null ? '' : lookupDisplayLabelWithInactive(source, itemId);

  return (
    <div className="field-cell lot-status-filter-item search-select-cell">
      <label className="field-label" htmlFor={fieldId}>
        {fieldLabel ?? t.lotFilter.labels.item}
      </label>
      <ItemSelect
        id={fieldId}
        includeInactive
        selectedOption={label === '' ? null : { value, label }}
        leadingOptions={[{ value: '', label: t.values.all }]}
        value={value}
        placeholder={t.values.all}
        {...(disabled === undefined ? {} : { disabled })}
        onChange={onChange}
      />
    </div>
  );
};
