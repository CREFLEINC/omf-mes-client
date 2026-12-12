import { messages } from '@omf-mes/i18n';

import { SelectField } from './select-field';
import type { AdjustHeaderDraft, SelectOption } from './types';

const t = messages.stockAdjust;

export interface HeaderFormProps {
  values: AdjustHeaderDraft;
  reasonOptions: SelectOption[];
  reasonNote?: string;
  fieldErrors: Record<string, string>;
  isLocked?: boolean;
  onChange: (patch: Partial<AdjustHeaderDraft>) => void;
}

export const HeaderForm = ({
  values,
  reasonOptions,
  reasonNote,
  fieldErrors,
  isLocked = false,
  onChange,
}: HeaderFormProps) => (
  <div className="form-grid stock-adjust-header-form">
    <SelectField
      label={t.fields.reasonCode}
      required
      searchable
      options={reasonOptions}
      value={values.reasonCode}
      placeholder={t.fields.reasonCodePlaceholder}
      note={reasonNote}
      error={fieldErrors.reasonCode}
      disabled={isLocked}
      onChange={(value) => {
        onChange({ reasonCode: value });
      }}
    />
  </div>
);
