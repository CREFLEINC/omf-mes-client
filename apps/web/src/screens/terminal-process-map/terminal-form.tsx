import { Button, Icon, TextField } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { InfoTip } from '../../patterns/info-tip';
import { CodeLockLabel, SaveErrorBanner } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { LoadErrorBanner } from './load-error-banner';
import {
  codeSelectOptions,
  lookupNote,
  type LookupResult,
  type TerminalCodeNames,
} from './lookups';
import { PagedSelectField } from './paged-select-field';
import { useEquipmentPages } from './queries';
import { SelectField } from './select-field';
import {
  equipmentLockedByWarehouse,
  POP_TYPE,
  warehouseErrorOf,
  type TerminalDraft,
  type TerminalErrors,
} from './terminal-draft';
import type { SelectOption } from './types';

const t = messages.terminalProcessMap;

const PICK_PAGE_SIZE = 50;

export interface TerminalFormProps {
  draft: TerminalDraft;
  errors: TerminalErrors;
  isNew: boolean;
  codeIsAuto?: boolean;
  saveError: ApiError | null;
  fieldErrors: Record<string, string>;
  plants: LookupResult;
  plantFixed?: boolean;
  codeNames: TerminalCodeNames;
  takesMany?: boolean;
  onChange: (patch: Partial<TerminalDraft>) => void;
  processRequired?: boolean;
  processNoteId?: string;
}

const toOptions = (entries: { value: string; label: string }[]): SelectOption[] =>
  entries.map((entry) => ({ value: entry.value, label: entry.label }));

const PRIMARY_TYPES: readonly string[] = [POP_TYPE, 'MOBILE'];

export const typeIcon = (code: string): string =>
  code === POP_TYPE ? 'desktop_windows' : code === 'MOBILE' ? 'smartphone' : 'hub';

export const TerminalForm = ({
  draft,
  errors,
  isNew,
  codeIsAuto = false,
  saveError,
  fieldErrors,
  plants,
  plantFixed = false,
  codeNames,
  takesMany = false,
  onChange,
  processRequired = false,
  processNoteId,
}: TerminalFormProps) => {
  const baseId = useId();
  const codeId = `${baseId}-code`;
  const typeName = `${baseId}-type-choice`;
  const [showAllTypes, setShowAllTypes] = useState(false);
  const hasPlant = draft.plant !== '';
  const hasType = draft.terminalTypeCode !== '';
  const isPop = draft.terminalTypeCode === POP_TYPE;
  const { client } = useApiClient();
  const plantRef = useRef<HTMLButtonElement>(null);
  const equipmentRef = useRef<HTMLButtonElement>(null);
  const warehouseRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<'plant' | 'equipment' | 'warehouse' | null>(null);
  useEffect(() => {
    const target =
      focusNext.current === 'plant'
        ? plantRef
        : focusNext.current === 'equipment'
          ? equipmentRef
          : focusNext.current === 'warehouse'
            ? warehouseRef
            : null;
    if (target?.current == null) return;
    focusNext.current = null;
    target.current.focus();
  });
  const fetchEquipments = useEquipmentPages(hasPlant ? Number(draft.plant) : undefined);
  const fetchWarehouses = async (q: string, page: number) => {
    const plantId = Number(draft.plant);
    const data = await runRequest(() =>
      client.GET('/mdm/warehouses', {
        params: { query: { plantId, ...(q === '' ? {} : { q }), page, size: PICK_PAGE_SIZE } },
      }),
    );
    return {
      options: data.items
        .filter((item) => item.isActive && item.plantId === plantId)
        .map((item) => ({
          value: String(item.warehouseId),
          label: `${item.warehouseCode} ${item.warehouseName}`,
        })),
      total: data.page.total,
    };
  };

  const typeError = errors.terminalTypeCode ?? fieldErrors.terminalTypeCode;
  const typeOptions = codeSelectOptions(codeNames.typeLookup, draft.terminalTypeCode);
  const isPrimaryType = (code: string): boolean => PRIMARY_TYPES.includes(code);
  const allTypesShown =
    showAllTypes || (draft.terminalTypeCode !== '' && !isPrimaryType(draft.terminalTypeCode));
  const shownTypes = allTypesShown
    ? typeOptions
    : typeOptions.filter((option) => isPrimaryType(option.value));
  const hiddenTypeCount = typeOptions.length - shownTypes.length;

  const typeCards = (
    <fieldset className="field-cell terminal-map-form-full terminal-map-type-field">
      <legend className="field-label">
        {t.terminal.type}
        <span className="required-mark" aria-hidden="true">
          {' '}
          *
        </span>
      </legend>
      <div className="terminal-map-type-options">
        {shownTypes.map((option) => {
          const hint = t.terminal.typeHints[option.value];
          return (
            <label
              key={option.value}
              className="terminal-map-type-option"
              data-checked={option.value === draft.terminalTypeCode ? 'true' : undefined}
            >
              <input
                type="radio"
                name={typeName}
                value={option.value}
                checked={option.value === draft.terminalTypeCode}
                onChange={() => {
                  const value = option.value;
                  if (value === POP_TYPE && draft.terminalTypeCode !== POP_TYPE)
                    focusNext.current = draft.plant === '' ? 'plant' : 'equipment';
                  onChange(
                    value === POP_TYPE
                      ? { terminalTypeCode: value }
                      : { terminalTypeCode: value, equipment: '', equipmentLabel: '' },
                  );
                }}
              />
              <Icon name={typeIcon(option.value)} size={24} aria-hidden />
              <span className="terminal-map-type-text">
                <span className="terminal-map-type-name">{option.label}</span>
                {hint !== undefined && <span className="terminal-map-type-hint">{hint}</span>}
              </span>
            </label>
          );
        })}
        {hiddenTypeCount > 0 && (
          <Button
            variant="text"
            size="sm"
            className="terminal-map-type-more"
            trailingIcon={<Icon name="expand_more" size={18} aria-hidden />}
            onClick={() => {
              setShowAllTypes(true);
            }}
          >
            {t.terminal.moreTypes}
          </Button>
        )}
      </div>
      {typeError !== undefined && <span className="field-error">{typeError}</span>}
    </fieldset>
  );

  const readOnlyField = (id: string, label: string, value: string) => (
    <div className="field-cell">
      <span className="field-label">
        <label htmlFor={id}>{label}</label>
      </span>
      <output id={id} className="terminal-map-form-static">
        {value}
      </output>
    </div>
  );

  const plantField = (
    <SelectField
      ref={plantRef}
      label={t.terminal.plant}
      required
      options={toOptions(plants.entries)}
      value={draft.plant}
      note={lookupNote(plants, t.terminal.plantLookupFailed)}
      error={errors.plant ?? fieldErrors.plantId}
      placeholder={t.terminal.plantPlaceholder}
      wide
      onChange={(value) => {
        if (value !== draft.plant) focusNext.current = 'warehouse';
        onChange(
          value === draft.plant
            ? { plant: value }
            : {
                plant: value,
                warehouse: '',
                warehouseLabel: '',
                warehouses: [],
                equipment: '',
                equipmentLabel: '',
              },
        );
      }}
    />
  );

  const setWarehouses = (warehouses: readonly SelectOption[], main: string) => {
    const warehouse = warehouses.some((each) => each.value === main)
      ? main
      : (warehouses[0]?.value ?? '');
    onChange({
      warehouses,
      warehouse,
      warehouseLabel: warehouses.find((each) => each.value === warehouse)?.label ?? '',
      ...(isPop && warehouse !== '' ? { equipment: '', equipmentLabel: '' } : {}),
    });
  };

  const oneWarehouseField = (
    <PagedSelectField
      ref={warehouseRef}
      label={t.terminal.warehouse}
      optionalMark={t.terminal.optionalMark}
      emptyLabel={t.terminal.equipmentNone}
      disabledLabel={hasPlant ? undefined : t.terminal.warehouseNeedsPlant}
      value={draft.warehouse}
      valueLabel={draft.warehouseLabel}
      queryKey={['terminal-process-map', 'warehouse-select', draft.plant]}
      fetchPage={fetchWarehouses}
      error={fieldErrors.warehouseId}
      onChange={(warehouse, warehouseLabel) => {
        onChange(
          isPop && warehouse !== ''
            ? { warehouse, warehouseLabel, equipment: '', equipmentLabel: '' }
            : { warehouse, warehouseLabel },
        );
      }}
    />
  );

  const manyWarehousesField = (
    <div className="terminal-map-form-full terminal-map-warehouses">
      <PagedSelectField
        ref={warehouseRef}
        label={t.terminal.warehouse}
        optionalMark={t.terminal.optionalMark}
        emptyLabel={
          draft.warehouses.length === 0 ? t.terminal.equipmentNone : t.terminal.warehouseAdd
        }
        disabledLabel={hasPlant ? undefined : t.terminal.warehouseNeedsPlant}
        value=""
        valueLabel=""
        queryKey={['terminal-process-map', 'warehouse-select', draft.plant]}
        fetchPage={fetchWarehouses}
        error={warehouseErrorOf(fieldErrors)}
        onChange={(value, label) => {
          if (value === '' || draft.warehouses.some((each) => each.value === value)) return;
          setWarehouses([...draft.warehouses, { value, label }], draft.warehouse);
        }}
      />
      {draft.warehouses.length > 0 && (
        <table className="terminal-map-warehouse-table">
          <thead>
            <tr>
              <th scope="col">{t.terminal.warehouseMain}</th>
              <th scope="col">{t.terminal.warehouse}</th>
              <th scope="col" aria-label={t.terminal.warehouseRemove} />
            </tr>
          </thead>
          <tbody>
            {draft.warehouses.map((each) => (
              <tr key={each.value}>
                <td>
                  <input
                    type="radio"
                    name={`${baseId}-main-warehouse`}
                    aria-label={`${t.terminal.warehouseMain} ${each.label}`}
                    checked={each.value === draft.warehouse}
                    onChange={() => {
                      setWarehouses(draft.warehouses, each.value);
                    }}
                  />
                </td>
                <td data-align="start">{each.label}</td>
                <td>
                  <button
                    type="button"
                    aria-label={`${each.label} ${t.terminal.warehouseRemove}`}
                    onClick={() => {
                      setWarehouses(
                        draft.warehouses.filter((other) => other.value !== each.value),
                        draft.warehouse,
                      );
                    }}
                  >
                    <Icon name="close" size={16} aria-hidden />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  const warehouseField = takesMany ? manyWarehousesField : oneWarehouseField;

  const equipmentField = (
    <PagedSelectField
      ref={equipmentRef}
      label={t.terminal.equipment}
      optionalMark={t.terminal.optionalMark}
      emptyLabel={t.terminal.equipmentNone}
      disabledLabel={
        !isPop
          ? t.terminal.equipmentPopOnly
          : !hasPlant
            ? t.terminal.warehouseNeedsPlant
            : equipmentLockedByWarehouse(draft)
              ? t.terminal.equipmentWarehouseSet
              : undefined
      }
      value={draft.equipment}
      valueLabel={draft.equipmentLabel}
      queryKey={['terminal-process-map', 'equipment-select', draft.plant]}
      fetchPage={fetchEquipments}
      error={fieldErrors.equipmentId}
      onChange={(equipment, equipmentLabel) => {
        onChange({ equipment, equipmentLabel });
      }}
    />
  );

  const processNote = processRequired ? (
    <p
      id={processNoteId}
      className="iqc-inspection-action-note terminal-map-form-full"
      data-tone="info"
      role="status"
    >
      <Icon name="info" size={16} aria-hidden />
      {t.grid.processRequired}
    </p>
  ) : null;

  return (
    <>
      <SaveErrorBanner error={saveError} />
      {plants.isError ? <LoadErrorBanner error={plants.error} onRetry={plants.refetch} /> : null}

      {isNew ? (
        <div className="form-grid terminal-map-form">
          {typeCards}
          {!plantFixed && plantField}
          {warehouseField}
          {equipmentField}
          <div className="field-cell">
            <span className="field-label terminal-map-code-label">
              <label htmlFor={codeId}>{t.terminal.code}</label>
              <span className="required-mark" aria-hidden="true">
                {' '}
                *
              </span>
              {codeIsAuto && <span className="terminal-map-auto-mark">{t.terminal.autoMark}</span>}
              <InfoTip text={t.terminal.codeLockedFooter} />
            </span>
            <TextField
              id={codeId}
              value={draft.terminalCode}
              disabled={!hasType}
              placeholder={hasType ? t.terminal.codePlaceholder : t.terminal.codeNeedsType}
              error={errors.terminalCode ?? fieldErrors.terminalCode}
              onChange={(event) => {
                onChange({ terminalCode: event.target.value });
              }}
            />
          </div>
          {processNote}
        </div>
      ) : (
        <div className="form-grid terminal-map-form">
          <div className="field-cell">
            <CodeLockLabel reason={t.terminal.codeLocked} reasonId={`${codeId}-lock`}>
              <span className="field-label">
                <label htmlFor={codeId}>{t.terminal.code}</label>
              </span>
            </CodeLockLabel>
            <output
              id={codeId}
              className="terminal-map-form-static"
              aria-describedby={`${codeId}-lock`}
            >
              {draft.terminalCode}
            </output>
          </div>
          {readOnlyField(`${baseId}-type`, t.terminal.type, codeNames.type(draft.terminalTypeCode))}
          {readOnlyField(
            `${baseId}-plant`,
            t.terminal.plant,
            plants.entries.find((entry) => entry.value === draft.plant)?.label ?? draft.plant,
          )}
          {warehouseField}
          {equipmentField}
          {readOnlyField(`${baseId}-status`, t.terminal.status, codeNames.status(draft.statusCode))}
          {processNote}
        </div>
      )}
    </>
  );
};
