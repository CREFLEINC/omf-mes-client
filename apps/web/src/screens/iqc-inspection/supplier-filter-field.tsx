import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { PartnerSelect } from '../../patterns/partner-select';

const t = messages.iqcInspection.filters;

const ALL_SUPPLIERS = [{ value: '', label: t.all }];

interface SupplierFilterFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export const SupplierFilterField = ({ value, onChange }: SupplierFilterFieldProps) => {
  const fieldId = useId();

  return (
    <div className="field-cell search-select-cell">
      <label className="field-label" htmlFor={fieldId}>
        {t.supplier}
      </label>
      <PartnerSelect
        id={fieldId}
        includeInactive
        leadingOptions={ALL_SUPPLIERS}
        value={value}
        placeholder={t.all}
        onChange={onChange}
      />
    </div>
  );
};
