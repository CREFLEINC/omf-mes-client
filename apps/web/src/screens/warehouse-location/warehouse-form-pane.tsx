import { Button, Chip, Dialog, Icon, Switch } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { useId, useState } from 'react';

import { Select } from '../../patterns/select';
import { UsageChip } from '../../patterns/usage-chip';
import {
  ConfirmTarget,
  IdentityHeader,
  type LocationFact,
  LocationFacts,
} from './location-identity';
import { PRODUCTION_WAREHOUSE_TYPE } from './mappers';
import type { LookupOptions, WarehouseFormValues } from './types';

export interface WarehouseFormPaneProps {
  values: WarehouseFormValues;
  baseline?: WarehouseFormValues | undefined;
  onChange: (patch: Partial<WarehouseFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  isActive: boolean;
  lookups: LookupOptions;
  onDeactivate: () => void;
  onActivate: () => void;
}

const t = messages.warehouseLocation;

export interface SelectFieldProps {
  label: string;
  required?: boolean;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  note?: string;
  placeholder?: string;
  labelHint?: string;
  trailing?: ReactNode;
}

export const SelectField = ({
  label,
  required = false,
  options,
  value,
  onChange,
  disabled = false,
  error,
  note,
  placeholder,
  labelHint,
  trailing,
}: SelectFieldProps) => {
  const id = useId();
  const describedById = `${id}-note`;
  const hintId = `${id}-hint`;
  const description = error ?? note;
  const describedBy =
    [labelHint ? hintId : null, description ? describedById : null].filter(Boolean).join(' ') ||
    undefined;

  return (
    <div className="field-cell">
      <span className="field-label warehouse-location-field-label">
        <span>
          <label htmlFor={id}>{label}</label>
          {required && (
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          )}
        </span>
        {labelHint && (
          <span id={hintId} className="field-note warehouse-location-inline-note">
            {labelHint}
          </span>
        )}
      </span>
      <div className="warehouse-location-field-row">
        <Select
          id={id}
          options={options}
          value={value}
          onChange={onChange}
          disabled={disabled}
          placeholder={placeholder}
          invalid={Boolean(error)}
          aria-required={required || undefined}
          aria-describedby={describedBy}
        />
        {trailing}
      </div>
      {description && (
        <span id={describedById} className={error ? 'field-error' : 'field-note'}>
          {description}
        </span>
      )}
    </div>
  );
};

const labelOf = (options: { value: string; label: string }[], value: string): string =>
  options.find((option) => option.value === value)?.label ?? value;

interface PendingFlag {
  field: 'isExternal' | 'isDefect';
  value: boolean;
}

const flagConfirmTitle = ({ field, value }: PendingFlag): string => {
  const confirm = field === 'isExternal' ? t.externalConfirm : t.defectConfirm;

  return value ? confirm.on : confirm.off;
};

export const WarehouseFormPane = ({
  values,
  baseline,
  onChange,
  fieldErrors,
  banner,
  isActive,
  lookups,
  onDeactivate,
  onActivate,
}: WarehouseFormPaneProps) => {
  const [pendingFlag, setPendingFlag] = useState<PendingFlag | null>(null);

  const changed = (field: keyof WarehouseFormValues): boolean =>
    baseline !== undefined && values[field] !== baseline[field];

  const facts: LocationFact[] = [
    { label: t.fields.plant, value: labelOf(lookups.plants, values.plantId) },
    {
      label: t.fields.businessUnit,
      value: labelOf(lookups.businessUnits, values.businessUnitId),
      required: true,
      error: fieldErrors.businessUnitId,
      changed: changed('businessUnitId'),
      edit: {
        onChange: (value) => onChange({ businessUnitId: value }),
        select: { value: values.businessUnitId, options: lookups.businessUnits },
      },
    },
    {
      label: t.fields.warehouseType,
      value: labelOf(lookups.warehouseTypes, values.warehouseTypeCode),
      required: true,
      error: fieldErrors.warehouseTypeCode,
      changed: changed('warehouseTypeCode'),
      edit: {
        onChange: (value) => onChange({ warehouseTypeCode: value }),
        select: { value: values.warehouseTypeCode, options: lookups.warehouseTypes },
      },
    },
    {
      label: t.fields.isExternal,
      value: '',
      changed: changed('isExternal'),
      control: (
        <Switch
          aria-label={t.fields.isExternal}
          checked={values.isExternal}
          onChange={(event) => setPendingFlag({ field: 'isExternal', value: event.target.checked })}
        />
      ),
    },
    {
      label: t.fields.isDefect,
      value: '',
      changed: changed('isDefect'),
      control: (
        <Switch
          aria-label={t.fields.isDefect}
          checked={values.isDefect}
          onChange={(event) => setPendingFlag({ field: 'isDefect', value: event.target.checked })}
        />
      ),
    },
    ...(values.warehouseTypeCode === PRODUCTION_WAREHOUSE_TYPE
      ? [
          {
            label: t.fields.replenishSource,
            value:
              values.replenishSourceWarehouseId === ''
                ? ''
                : labelOf(lookups.replenishSources, values.replenishSourceWarehouseId),
            error: fieldErrors.replenishSourceWarehouseId,
            changed: changed('replenishSourceWarehouseId'),
            wide: true,
            edit: {
              onChange: (value: string) => onChange({ replenishSourceWarehouseId: value }),
              select: {
                value: values.replenishSourceWarehouseId,
                options: lookups.replenishSources,
              },
            },
          } satisfies LocationFact,
        ]
      : []),
  ];

  const identityErrors = [fieldErrors.warehouseCode, fieldErrors.warehouseName].filter(
    (error): error is string => error !== undefined,
  );

  return (
    <section className="warehouse-location-form warehouse-info" aria-label={t.sections.warehouse}>
      {banner}

      <IdentityHeader
        icon={{ name: 'warehouse', tone: 'zone' }}
        kind={t.fields.warehouse}
        code={values.warehouseCode}
        codeLabel={t.fields.warehouseCode}
        name={values.warehouseName}
        nameLabel={t.fields.warehouseName}
        chips={
          values.isExternal || values.isDefect ? (
            <>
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
          ) : undefined
        }
      />
      {identityErrors.map((error) => (
        <span key={error} className="field-error">
          {error}
        </span>
      ))}
      <LocationFacts facts={facts} />
      <div className="warehouse-info-state">
        <span className="warehouse-info-state-label">{t.fields.isActive}</span>
        <UsageChip isActive={isActive} />
        <Button
          variant="outlined"
          size="sm"
          className="location-state-button"
          leadingIcon={<Icon name={isActive ? 'block' : 'restart_alt'} size={18} />}
          onClick={isActive ? onDeactivate : onActivate}
        >
          {isActive ? messages.common.deactivate : t.actions.activate}
        </Button>
      </div>

      <Dialog
        className="dialog-icon-warning location-dialog"
        open={pendingFlag !== null}
        onClose={() => setPendingFlag(null)}
        size="sm"
        title={pendingFlag === null ? '' : flagConfirmTitle(pendingFlag)}
        closeOnBackdropClick={false}
        footer={
          <>
            <Button variant="outlined" onClick={() => setPendingFlag(null)}>
              {messages.common.cancel}
            </Button>
            <Button
              onClick={() => {
                if (pendingFlag !== null) onChange({ [pendingFlag.field]: pendingFlag.value });
                setPendingFlag(null);
              }}
            >
              {messages.common.confirm}
            </Button>
          </>
        }
      >
        <ConfirmTarget
          tone="warning"
          icon="warning"
          code={values.warehouseCode}
          name={values.warehouseName}
        >
          {pendingFlag?.field === 'isExternal' && pendingFlag.value && (
            <p className="location-confirm-line">{t.externalConfirm.hiddenNote}</p>
          )}
        </ConfirmTarget>
      </Dialog>
    </section>
  );
};
