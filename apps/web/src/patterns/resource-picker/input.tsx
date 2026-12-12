import { SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { ResourcePickerDialog } from './dialog';
import type { ResourceKind, ResourceRow } from './queries';

const t = messages.resourcePicker;

export interface ResourcePickerInputProps {
  id: string;
  kind: ResourceKind;
  plantId: number | null;
  lineId?: number | null;
  valueLabel: string;
  disabled?: boolean;
  invalid?: boolean;
  'aria-describedby'?: string;
  onPick: (row: ResourceRow) => void;
  onClear: () => void;
}

export const ResourcePickerInput = ({
  id,
  kind,
  plantId,
  lineId = null,
  valueLabel,
  disabled: lockedByCaller = false,
  invalid = false,
  'aria-describedby': describedBy,
  onPick,
  onClear,
}: ResourcePickerInputProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const disabled = lockedByCaller || plantId === null;
  const open = (): void => {
    if (!disabled) setIsOpen(true);
  };

  return (
    <>
      <SearchInput
        id={id}
        value={valueLabel}
        readOnly
        title={valueLabel === '' ? undefined : valueLabel}
        placeholder={t.open}
        aria-haspopup="dialog"
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        clearLabel={t.clear[kind]}
        disabled={disabled}
        onClick={open}
        onSearch={open}
        onChange={() => undefined}
        onClear={onClear}
      />
      {isOpen && (
        <ResourcePickerDialog
          kind={kind}
          plantId={plantId}
          lineId={lineId}
          onClose={() => setIsOpen(false)}
          onConfirm={(row) => {
            onPick(row);
            setIsOpen(false);
          }}
        />
      )}
    </>
  );
};
