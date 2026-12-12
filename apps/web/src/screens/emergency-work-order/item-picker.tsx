import { SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { ItemPickerDialog } from '../../patterns/item-picker';
import type { SelectedItem } from './types';

export interface ItemPickerProps {
  selected: SelectedItem | null;
  onSelect: (item: SelectedItem | null) => void;
}

export const ItemPicker = ({ selected, onSelect }: ItemPickerProps) => {
  const t = messages.emergencyWorkOrder.itemPicker;
  const [isOpen, setOpen] = useState(false);
  const label = selected === null ? '' : `${selected.itemCode} · ${selected.itemName}`;
  const open = (): void => {
    setOpen(true);
  };

  return (
    <section className="pane emergency-work-order-pane" aria-label={t.title}>
      <h2 className="pane-title">
        {t.title}
        <span aria-hidden="true" className="required-mark">
          *
        </span>
      </h2>

      <SearchInput
        label={t.label}
        containerClassName={label === '' ? 'emergency-work-order-required-empty' : undefined}
        value={label}
        readOnly
        title={label === '' ? undefined : label}
        placeholder={t.placeholder}
        required
        aria-haspopup="dialog"
        clearLabel={t.clear}
        onClick={open}
        onSearch={open}
        onChange={() => undefined}
        onClear={() => {
          onSelect(null);
        }}
      />

      {isOpen && (
        <ItemPickerDialog
          multiple={false}
          hasRouting
          compact
          showAvailability={false}
          emptyText={t.empty}
          confirmLabel={t.confirm}
          onClose={() => {
            setOpen(false);
          }}
          onConfirm={([item]) => {
            if (item !== undefined) {
              onSelect({
                itemId: item.itemId,
                itemCode: item.itemCode,
                itemName: item.itemName,
                baseUomId: item.baseUomId,
              });
            }

            setOpen(false);
          }}
        />
      )}
    </section>
  );
};
