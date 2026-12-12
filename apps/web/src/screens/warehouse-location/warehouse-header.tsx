import { Button, Chip, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { IdentityHeader } from './location-identity';
import type { LookupOptions, WarehouseFormValues } from './types';

const t = messages.warehouseLocation;

export interface WarehouseHeaderProps {
  values: WarehouseFormValues;
  isActive: boolean;
  lookups: LookupOptions;
  onEdit: () => void;
}

const labelOf = (options: { value: string; label: string }[], value: string): string =>
  options.find((option) => option.value === value)?.label ?? value;

export const WarehouseHeader = ({ values, isActive, lookups, onEdit }: WarehouseHeaderProps) => {
  const typeLabel = labelOf(lookups.warehouseTypes, values.warehouseTypeCode);
  const meta = [
    labelOf(lookups.plants, values.plantId),
    labelOf(lookups.businessUnits, values.businessUnitId),
  ].filter((text) => text !== '');

  return (
    <section className="warehouse-header" aria-label={t.fields.warehouse}>
      <div className="warehouse-header-top">
        <IdentityHeader
          icon={{ name: 'warehouse', tone: 'zone' }}
          kind={t.fields.warehouse}
          code={values.warehouseCode}
          codeLabel={t.fields.warehouseCode}
          name={values.warehouseName}
          nameLabel={t.fields.warehouseName}
          chips={
            <>
              {typeLabel !== '' && (
                <Chip size="sm" status="idle">
                  {typeLabel}
                </Chip>
              )}
              {values.isExternal && (
                <Chip size="sm" status="idle">
                  {t.fields.isExternal}
                </Chip>
              )}
              {values.isDefect && (
                <Chip size="sm" status="error">
                  {t.fields.isDefect}
                </Chip>
              )}
            </>
          }
          isActive={isActive}
        />
        <Button
          variant="outlined"
          size="sm"
          leadingIcon={<Icon name="edit" size={18} />}
          onClick={onEdit}
        >
          {t.actions.editWarehouse}
        </Button>
      </div>
      <div className="warehouse-header-meta">
        {meta.map((text) => (
          <span key={text}>{text}</span>
        ))}
        {values.replenishSourceWarehouseId !== '' && (
          <dl>
            <dt>{t.fields.replenishSource}</dt>
            <dd>{labelOf(lookups.replenishSources, values.replenishSourceWarehouseId)}</dd>
          </dl>
        )}
        {values.locationPrefix !== '' && (
          <dl>
            <dt>{t.locationPrefix.label}</dt>
            <dd>
              <span className="warehouse-header-prefix">{values.locationPrefix}</span>
              <Icon name="lock" size={14} aria-hidden="true" />
            </dd>
          </dl>
        )}
      </div>
    </section>
  );
};
