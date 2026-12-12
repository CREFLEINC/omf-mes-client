import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { UsageChip } from '../../patterns/usage-chip';
import { codeValueName, lookupLabel, type CodeValueOption } from './options';
import type { Item, LookupEntry } from './types';

const t = messages.itemExtendedAttrs;

type ItemWithErp = Item & { erpSpec?: string | null; erpItemGroupCode?: string | null };

export interface ItemOriginFactsProps {
  item: ItemWithErp;
  uomEntries: LookupEntry[];
  isUomLoading: boolean;
  isUomError?: boolean;
  itemTypeOptions?: readonly CodeValueOption[];
  mesCategoryName: string;
}

const orEmptyMark = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.values.empty : value;

export const ItemOriginFacts = ({
  item,
  uomEntries,
  isUomLoading,
  isUomError,
  itemTypeOptions,
  mesCategoryName,
}: ItemOriginFactsProps) => {
  const idBase = useId();
  const facts = [
    {
      key: 'code',
      label: t.origin.fields.itemCode,
      value: orEmptyMark(item.itemCode),
      strong: true,
    },
    {
      key: 'name',
      label: t.origin.fields.itemName,
      value: orEmptyMark(item.itemName),
      wide: true,
    },
    {
      key: 'type',
      label: t.origin.fields.itemType,
      value: orEmptyMark(codeValueName(itemTypeOptions, item.itemTypeCode)),
    },
    { key: 'spec', label: t.origin.fields.spec, value: orEmptyMark(item.erpSpec) },
    { key: 'group', label: t.origin.fields.itemGroup, value: orEmptyMark(item.erpItemGroupCode) },
    {
      key: 'uom',
      label: t.origin.fields.baseUom,
      value: lookupLabel(uomEntries, item.baseUomId, isUomLoading, isUomError),
    },
    { key: 'mes', label: t.attrs.fields.mesCategory, value: orEmptyMark(mesCategoryName) },
    {
      key: 'active',
      label: t.attrs.fields.isActive,
      value: <UsageChip isActive={item.isActive} />,
    },
  ];

  return (
    <div className="bom-parent-box">
      <dl className="bom-parent-grid" aria-label={t.panes.itemOrigin}>
        {facts.map((fact) => (
          <div key={fact.key} data-wide={fact.wide === true ? '' : undefined}>
            <dt id={`${idBase}-${fact.key}`}>{fact.label}</dt>
            <dd
              aria-labelledby={`${idBase}-${fact.key}`}
              className={fact.strong === true ? 'bom-tree-code' : undefined}
            >
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};
