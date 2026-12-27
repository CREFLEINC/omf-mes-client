import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { SelectOption } from '@crefle/web-ui';
import { useQuery } from '@tanstack/react-query';
import { forwardRef, useState } from 'react';

import { useApiClient } from './api-context';
import { plantIdQuery } from './master-data-plant';
import { runRequest } from './request';
import { type PagedOption, PagedSelect, type PagedSelectProps } from './select';

export const ITEM_SELECT_PAGE_SIZE = 50;

export const itemOptionLabel = (item: {
  itemCode: string;
  itemName: string;
  erpSpec?: string | null;
}): string =>
  [item.itemCode, item.itemName, item.erpSpec?.trim() ?? '']
    .filter((part) => part !== '')
    .join(' · ');

const optionLabel = (item: Item): string =>
  item.isActive
    ? itemOptionLabel(item)
    : `${itemOptionLabel(item)}${messages.common.reference.inactiveSuffix}`;

export interface ItemSelectProps extends Omit<
  PagedSelectProps,
  'queryKey' | 'fetchPage' | 'onOptionChange'
> {
  includeInactive?: boolean;
  onItemChange?: (item: Item) => void;
  itemTypeCodes?: readonly string[];
  plantId?: string;
}

type Item = components['schemas']['Item'];

export const ItemSelect = forwardRef<HTMLButtonElement, ItemSelectProps>(function ItemSelect(
  {
    includeInactive = false,
    onItemChange,
    itemTypeCodes,
    plantId = '',
    onChange,
    selectedOption,
    ...rest
  },
  ref,
) {
  const { client } = useApiClient();
  const [picked, setPicked] = useState<SelectOption | null>(null);

  const value = rest.value ?? null;
  const itemId = value !== null && /^\d+$/.test(value) ? Number(value) : null;
  const given =
    selectedOption?.value === value ? selectedOption : picked?.value === value ? picked : null;
  const known = given !== null && given !== undefined;
  const byId = useQuery({
    queryKey: ['item-select', 'by-id', itemId],
    enabled: itemId !== null && !known,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId: itemId ?? 0 } }, signal }),
      );
      return { value: String(data.item.itemId), label: optionLabel(data.item) };
    },
  });
  const resolved = known ? given : (byId.data ?? null);

  return (
    <PagedSelect
      {...rest}
      ref={ref}
      fitValue
      selectedOption={resolved}
      queryKey={['item-select', includeInactive, itemTypeCodes?.join(',') ?? '', plantId]}
      {...(onChange !== undefined ? { onChange } : {})}
      onOptionChange={(option) => {
        setPicked({ value: option.value, label: option.label });
        if (option.data !== undefined) onItemChange?.(option.data as Item);
      }}
      fetchPage={async (q, page) => {
        const data = await runRequest(() =>
          client.GET('/mdm/items', {
            params: {
              query: {
                ...(q === '' ? {} : { q }),
                ...(includeInactive ? { includeInactive: true } : {}),
                ...(itemTypeCodes === undefined || itemTypeCodes.length === 0
                  ? {}
                  : { itemTypeCode: [...itemTypeCodes] }),
                ...plantIdQuery(plantId),
                page,
                size: ITEM_SELECT_PAGE_SIZE,
              },
            },
          }),
        );
        return {
          options: data.items.map((item): PagedOption => ({
            value: String(item.itemId),
            label: optionLabel(item),
            data: item,
          })),
          total: data.page.total,
        };
      }}
    />
  );
});
