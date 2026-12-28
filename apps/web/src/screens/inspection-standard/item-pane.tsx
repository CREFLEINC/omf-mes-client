import {
  Checkbox,
  Chip,
  type Column,
  EmptyState,
  Icon,
  IconButton,
  SkeletonText,
  Switch,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { RowDragGrip } from '../../patterns/row-drag-grip';
import { displayUom } from '../../patterns/uom-display';
import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { Select } from '../../patterns/select';
import { toleranceText } from '../../patterns/tolerance-text';

import { BOOLEAN_DATA_TYPE } from './code-options';
import { NUMERIC_DATA_TYPE, XRF_DATA_TYPE } from './item-validation';
import type { ItemDraft, SelectOption } from './types';

const t = messages.inspectionStandard;

export interface ItemPaneProps {
  drafts: ItemDraft[];
  uomLabel: (uomId: string) => string;
  dataTypeLabel: (dataTypeCode: string) => string;
  xrfMaterialLabel: (xrfMaterialId: string) => string;
  isLoading: boolean;
  isVersionSelected: boolean;
  loadError: ReactNode;
  optionsNotice: ReactNode;
  isEditable: boolean;
  banner: ReactNode;
  onRemove: (draftId: string) => void;
  onReorder: (from: number, to: number) => void;
  inlineEdit?: InlineEdit;
}

export interface InlineEdit {
  baseline: readonly ItemDraft[];
  errorsOf: (draft: ItemDraft) => Record<string, string>;
  warningsOf?: (draft: ItemDraft) => Record<string, string>;
  showErrors: boolean;
  onChange: (draftId: string, patch: Partial<ItemDraft>) => void;
  options: {
    dataType: (value: string) => SelectOption[];
    uom: (value: string) => SelectOption[];
    method: (value: string) => SelectOption[];
    xrfMaterial: (value: string) => SelectOption[];
  };
}

const num = (value: string): number | null => (value === '' ? null : Number(value));
const fmt = (value: number): string => String(Number(value.toFixed(6)));

export const specLayers = (draft: ItemDraft, unit: string | null): [string, string | null] => {
  const target = num(draft.targetValue);
  const lower = num(draft.lowerLimit);
  const upper = num(draft.upperLimit);
  const withUnit = (text: string): string => (unit === null ? text : `${text} ${unit}`);
  const range =
    lower !== null && upper !== null
      ? t.values.range(fmt(lower), fmt(upper))
      : lower !== null
        ? `≥ ${fmt(lower)}`
        : upper !== null
          ? `≤ ${fmt(upper)}`
          : null;
  if (target === null) return [range === null ? t.values.empty : withUnit(range), null];
  if (lower === null || upper === null) return [withUnit(fmt(target)), range];
  return [withUnit(toleranceText(target, lower, upper)), range];
};

export const tolPlusOf = (draft: ItemDraft): string => {
  const target = num(draft.targetValue);
  const upper = num(draft.upperLimit);
  return target === null || upper === null || Number.isNaN(target) || Number.isNaN(upper)
    ? ''
    : fmt(upper - target);
};

export const tolMinusOf = (draft: ItemDraft): string => {
  const target = num(draft.targetValue);
  const lower = num(draft.lowerLimit);
  return target === null || lower === null || Number.isNaN(target) || Number.isNaN(lower)
    ? ''
    : fmt(target - lower);
};

export type SpecField = 'targetValue' | 'tolPlus' | 'tolMinus' | 'lowerLimit' | 'upperLimit';

export const specPatch = (draft: ItemDraft, field: SpecField, text: string): Partial<ItemDraft> => {
  const value = text.trim();
  const parsed = value === '' ? null : Number(value);
  const valid = parsed === null || !Number.isNaN(parsed);
  if (field === 'lowerLimit' || field === 'upperLimit') return { [field]: value };
  const target = num(draft.targetValue);
  if (field === 'targetValue') {
    if (!valid || parsed === null) return { targetValue: value };
    const plus = tolPlusOf(draft);
    const minus = tolMinusOf(draft);
    return {
      targetValue: value,
      ...(plus === '' ? {} : { upperLimit: fmt(parsed + Number(plus)) }),
      ...(minus === '' ? {} : { lowerLimit: fmt(parsed - Number(minus)) }),
    };
  }
  if (!valid || target === null || Number.isNaN(target)) return {};
  const limit = field === 'tolPlus' ? 'upperLimit' : 'lowerLimit';
  if (parsed === null) return { [limit]: '' };
  return { [limit]: fmt(field === 'tolPlus' ? target + parsed : target - parsed) };
};

const DerivedField = ({
  value,
  onChange,
  disabled,
  label,
  changed,
}: {
  value: string;
  onChange: (text: string) => void;
  disabled: boolean;
  label: string;
  changed: boolean;
}) => {
  const [text, setText] = useState<string | null>(null);
  return (
    <TextField
      size="sm"
      inputMode="decimal"
      aria-label={label}
      disabled={disabled}
      value={text ?? value}
      containerClassName={`inspection-standard-cell-input${changed ? ' is-changed' : ''}`}
      onFocus={() => setText(value)}
      onBlur={() => setText(null)}
      onChange={(event) => {
        setText(event.target.value);
        onChange(event.target.value);
      }}
    />
  );
};

const judgmentLabel = (draft: ItemDraft): string =>
  draft.automaticJudgment ? t.fields.automaticJudgment : t.values.none;

export const ItemPane = ({
  drafts,
  uomLabel,
  dataTypeLabel,
  xrfMaterialLabel,
  isLoading,
  isVersionSelected,
  loadError,
  optionsNotice,
  isEditable,
  banner,
  onRemove,
  onReorder,
  inlineEdit,
}: ItemPaneProps) => {
  const grip = (rowIndex: number) => (
    <RowDragGrip
      index={rowIndex}
      total={drafts.length}
      label={t.inline.moveRow(rowIndex + 1)}
      onMove={onReorder}
      movedText={(to) => t.inline.rowMoved(to, drafts.length)}
    />
  );

  const columns: Column<ItemDraft>[] = [
    {
      key: 'displayNo',
      header: t.fields.sequence,
      align: 'center',
      width: '64px',
      render: (_row, rowIndex) => (isEditable ? grip(rowIndex) : String(rowIndex + 1)),
    },
    {
      key: 'inspectionItemCode',
      header: t.fields.itemSpec,
      render: (row) => {
        const label = t.values.itemLabel(row.inspectionItemCode, row.inspectionItemName);
        return (
          <CutHint className="inspection-standard-item-cell" text={label}>
            {row.requiredFlag && (
              <Chip variant="status" size="sm" status="idle">
                {t.fields.requiredFlag}
              </Chip>
            )}
            <span className="inspection-standard-item-name" data-cut-text>
              {label}
            </span>
          </CutHint>
        );
      },
    },
    {
      key: 'spec',
      header: t.fields.spec,
      align: 'center',
      width: '170px',
      render: (row) => {
        if (row.dataTypeCode === XRF_DATA_TYPE) {
          return (
            <span className="inspection-standard-spec">
              {t.values.xrfSpec(xrfMaterialLabel(row.xrfMaterialId))}
            </span>
          );
        }
        if (row.dataTypeCode !== '' && row.dataTypeCode !== 'NUMERIC') {
          return (
            <span className="inspection-standard-spec-muted">
              {dataTypeLabel(row.dataTypeCode)}
            </span>
          );
        }
        const code = row.uomId === '' ? null : (uomLabel(row.uomId).split(' · ')[0] ?? null);
        const unit = code === null ? null : displayUom(code);
        const [top] = specLayers(row, unit);
        return <span className="inspection-standard-spec">{top}</span>;
      },
    },
    {
      key: 'measurementCount',
      header: t.fields.measurementCount,
      align: 'center',
      width: '96px',
    },
    {
      key: 'judgment',
      header: t.fields.judgment,
      align: 'center',
      width: '96px',
      render: (row) => judgmentLabel(row),
    },
    {
      key: 'rowActions',
      header: t.fields.rowActions,
      align: 'center',
      width: '96px',
      render: (row, rowIndex) => (
        <IconButton
          icon="delete"
          size="sm"
          aria-label={t.actions.removeItem(rowIndex + 1)}
          disabled={!isEditable}
          onClick={() => onRemove(row.draftId)}
        />
      ),
    },
  ];

  const editColumns: Column<ItemDraft>[] | null =
    inlineEdit === undefined
      ? null
      : (() => {
          const ti = t.inline;
          const baseOf = (row: ItemDraft) =>
            inlineEdit.baseline.find((base) => base.draftId === row.draftId);
          const isChanged = (row: ItemDraft, key: keyof ItemDraft): boolean => {
            const base = baseOf(row);
            return base === undefined || base[key] !== row[key];
          };
          const isRowChanged = (row: ItemDraft): boolean => {
            const base = baseOf(row);
            return (
              base === undefined ||
              (Object.keys(row) as (keyof ItemDraft)[]).some((key) => base[key] !== row[key])
            );
          };
          const errorsOf = (row: ItemDraft): Record<string, string> =>
            inlineEdit.showErrors ? inlineEdit.errorsOf(row) : {};
          const isNumeric = (row: ItemDraft): boolean =>
            row.dataTypeCode === '' || row.dataTypeCode === NUMERIC_DATA_TYPE;
          const isXrf = (row: ItemDraft): boolean => row.dataTypeCode === XRF_DATA_TYPE;
          const box = (changed: boolean, error: string | undefined, warning?: string): string =>
            `inspection-standard-cell-input${error !== undefined ? ' is-invalid' : warning !== undefined ? ' is-warning' : changed ? ' is-changed' : ''}`;
          const warningsOf = (row: ItemDraft): Record<string, string> =>
            inlineEdit.warningsOf?.(row) ?? {};
          const input = (
            row: ItemDraft,
            rowIndex: number,
            field:
              | 'inspectionItemCode'
              | 'inspectionItemName'
              | 'targetValue'
              | 'lowerLimit'
              | 'upperLimit'
              | 'measurementCount',
            header: string,
            numeric = false,
          ) => {
            const error = errorsOf(row)[field];
            const warning = warningsOf(row)[field];
            return (
              <TextField
                size="sm"
                aria-label={ti.cellLabel(rowIndex + 1, header)}
                aria-invalid={error !== undefined || undefined}
                title={error ?? warning}
                inputMode={numeric ? 'decimal' : undefined}
                value={row[field]}
                containerClassName={`${box(isChanged(row, field), error, warning)}${numeric ? '' : ' is-text'}`}
                onChange={(event) =>
                  inlineEdit.onChange(
                    row.draftId,
                    field === 'inspectionItemCode' ||
                      field === 'inspectionItemName' ||
                      field === 'measurementCount'
                      ? { [field]: event.target.value }
                      : specPatch(row, field, event.target.value),
                  )
                }
              />
            );
          };
          const derived = (
            row: ItemDraft,
            rowIndex: number,
            field: 'tolPlus' | 'tolMinus',
            header: string,
          ) => (
            <DerivedField
              label={ti.cellLabel(rowIndex + 1, header)}
              disabled={row.targetValue === ''}
              value={field === 'tolPlus' ? tolPlusOf(row) : tolMinusOf(row)}
              changed={(() => {
                const base = baseOf(row);
                const tolOf = field === 'tolPlus' ? tolPlusOf : tolMinusOf;
                return base === undefined || tolOf(base) !== tolOf(row);
              })()}
              onChange={(text) => inlineEdit.onChange(row.draftId, specPatch(row, field, text))}
            />
          );
          const limit = (
            row: ItemDraft,
            rowIndex: number,
            key: 'lowerLimit' | 'upperLimit',
            header: string,
          ) => {
            if (!isNumeric(row)) return null;
            if (row.targetValue === '') return input(row, rowIndex, key, header, true);
            const error = errorsOf(row)[key];
            return (
              <span
                className={`inspection-standard-limit-text${error !== undefined ? ' is-invalid' : ''}`}
                title={error}
              >
                {row[key]}
              </span>
            );
          };
          const noSpec = (row: ItemDraft): string =>
            isXrf(row)
              ? ti.xrfSpec
              : ti.noSpec(
                  row.dataTypeCode === BOOLEAN_DATA_TYPE
                    ? ti.okNg
                    : dataTypeLabel(row.dataTypeCode),
                );
          const select = (
            row: ItemDraft,
            rowIndex: number,
            field:
              | 'dataTypeCode'
              | 'xrfMaterialId'
              | 'uomId'
              | 'inspectionMethodCode'
              | 'defaultInspectionEquipmentId',
            header: string,
            options: SelectOption[],
            onPick: (value: string) => Partial<ItemDraft>,
          ) => {
            const error = errorsOf(row)[field];
            return (
              <span className={box(isChanged(row, field), error)} title={error}>
                <Select
                  size="sm"
                  aria-label={ti.cellLabel(rowIndex + 1, header)}
                  options={options}
                  value={row[field]}
                  placeholder={t.values.empty}
                  invalid={error !== undefined}
                  onChange={(value) => inlineEdit.onChange(row.draftId, onPick(value))}
                />
              </span>
            );
          };
          const pickDataType = (dataTypeCode: string): Partial<ItemDraft> => {
            if (dataTypeCode === XRF_DATA_TYPE) {
              return {
                dataTypeCode,
                uomId: '',
                targetValue: '',
                lowerLimit: '',
                upperLimit: '',
                measurementCount: '1',
              };
            }
            return dataTypeCode !== '' && dataTypeCode !== NUMERIC_DATA_TYPE
              ? {
                  dataTypeCode,
                  xrfMaterialId: '',
                  uomId: '',
                  targetValue: '',
                  lowerLimit: '',
                  upperLimit: '',
                }
              : { dataTypeCode, xrfMaterialId: '' };
          };
          const xrfColumn: Column<ItemDraft>[] = drafts.some(isXrf)
            ? [
                {
                  key: 'xrfMaterialId',
                  header: ti.xrfMaterial,
                  width: '160px',
                  align: 'center',
                  render: (row, rowIndex) =>
                    isXrf(row)
                      ? select(
                          row,
                          rowIndex,
                          'xrfMaterialId',
                          ti.xrfMaterial,
                          opts.xrfMaterial(row.xrfMaterialId),
                          (xrfMaterialId) => ({ xrfMaterialId }),
                        )
                      : null,
                },
              ]
            : [];
          const opts = inlineEdit.options;
          return [
            {
              key: 'displayNo',
              header: ti.no,
              width: '64px',
              align: 'center',
              render: (row, rowIndex) => (
                <>
                  {isRowChanged(row) && <span className="inspection-standard-row-changed" hidden />}
                  {grip(rowIndex)}
                </>
              ),
            },
            {
              key: 'inspectionItemCode',
              header: ti.code,
              width: '104px',
              align: 'center',
              render: (row, rowIndex) => input(row, rowIndex, 'inspectionItemCode', ti.code),
            },
            {
              key: 'inspectionItemName',
              header: ti.item,
              render: (row, rowIndex) => input(row, rowIndex, 'inspectionItemName', ti.item),
            },
            {
              key: 'dataTypeCode',
              header: ti.dataType,
              width: '104px',
              align: 'center',
              render: (row, rowIndex) =>
                select(
                  row,
                  rowIndex,
                  'dataTypeCode',
                  ti.dataType,
                  opts.dataType(row.dataTypeCode),
                  pickDataType,
                ),
            },
            ...xrfColumn,
            {
              key: 'targetValue',
              header: t.fields.targetValue,
              width: '80px',
              align: 'center',
              render: (row, rowIndex) =>
                isNumeric(row) ? (
                  input(row, rowIndex, 'targetValue', t.fields.targetValue, true)
                ) : (
                  <span className="inspection-standard-no-spec">{noSpec(row)}</span>
                ),
            },
            {
              key: 'tolPlus',
              header: ti.tolPlus,
              width: '88px',
              align: 'center',
              render: (row, rowIndex) =>
                isNumeric(row) ? derived(row, rowIndex, 'tolPlus', ti.tolPlus) : null,
            },
            {
              key: 'tolMinus',
              header: ti.tolMinus,
              width: '88px',
              align: 'center',
              render: (row, rowIndex) =>
                isNumeric(row) ? derived(row, rowIndex, 'tolMinus', ti.tolMinus) : null,
            },
            {
              key: 'lowerLimit',
              header: ti.lower,
              align: 'center',
              width: '68px',
              render: (row, rowIndex) => limit(row, rowIndex, 'lowerLimit', ti.lower),
            },
            {
              key: 'upperLimit',
              header: ti.upper,
              align: 'center',
              width: '68px',
              render: (row, rowIndex) => limit(row, rowIndex, 'upperLimit', ti.upper),
            },
            {
              key: 'uomId',
              header: ti.uom,
              width: '96px',
              align: 'center',
              render: (row, rowIndex) =>
                isNumeric(row)
                  ? select(row, rowIndex, 'uomId', ti.uom, opts.uom(row.uomId), (uomId) => ({
                      uomId,
                    }))
                  : null,
            },
            {
              key: 'measurementCount',
              header: ti.count,
              width: '56px',
              align: 'center',
              render: (row, rowIndex) =>
                isXrf(row) ? (
                  <span className="inspection-standard-limit-text">{row.measurementCount}</span>
                ) : (
                  input(row, rowIndex, 'measurementCount', ti.count, true)
                ),
            },
            {
              key: 'judgment',
              header: t.fields.judgment,
              width: '88px',
              align: 'center',
              render: (row, rowIndex) => (
                <span
                  className={`inspection-standard-cell-switch${isChanged(row, 'automaticJudgment') ? ' is-changed' : ''}`}
                >
                  <Switch
                    aria-label={ti.cellLabel(rowIndex + 1, t.fields.judgment)}
                    checked={row.automaticJudgment}
                    label={row.automaticJudgment ? ti.judgmentAuto : ti.judgmentManual}
                    onChange={(event) =>
                      inlineEdit.onChange(row.draftId, { automaticJudgment: event.target.checked })
                    }
                  />
                </span>
              ),
            },
            {
              key: 'requiredFlag',
              header: ti.required,
              width: '52px',
              align: 'center',
              render: (row, rowIndex) => (
                <span
                  className={`inspection-standard-cell-check${isChanged(row, 'requiredFlag') ? ' is-changed' : ''}`}
                >
                  <Checkbox
                    aria-label={ti.cellLabel(rowIndex + 1, ti.required)}
                    checked={row.requiredFlag}
                    onChange={(event) =>
                      inlineEdit.onChange(row.draftId, { requiredFlag: event.target.checked })
                    }
                  />
                </span>
              ),
            },
            {
              key: 'rowActions',
              header: '',
              align: 'center',
              width: '40px',
              render: (row, rowIndex) => (
                <IconButton
                  icon="delete"
                  size="sm"
                  className="inspection-standard-row-remove"
                  aria-label={t.actions.removeItem(rowIndex + 1)}
                  onClick={() => onRemove(row.draftId)}
                />
              ),
            },
          ];
        })();

  const listSlot = (): ReactNode => {
    if (!isVersionSelected) {
      return (
        <EmptyState
          size="sm"
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="layers" size={20} />
            </span>
          }
          title={t.empty.versionNotSelected}
          description={t.empty.versionNotSelectedDescription}
        />
      );
    }

    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.items}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    if (editColumns !== null) {
      return (
        <ListTable
          label={t.panes.items}
          storageKey="omf-mes:inspection-standard:columns:item-edit"
          className="inspection-standard-item-rows is-editing"
          columns={editColumns}
          rows={drafts}
          getRowId={(row) => row.draftId}
          empty={
            <EmptyState
              size="sm"
              live
              icon={<Icon name="content_paste_off" size={32} />}
              title={t.empty.itemNoneTitle}
              description={t.empty.itemNoneDescription}
            />
          }
        />
      );
    }

    return (
      <ListTable
        label={t.panes.items}
        storageKey="omf-mes:inspection-standard:columns:items:v4"
        orderKey="omf-mes:inspection-standard:columns:items:order:v3"
        className="inspection-standard-item-rows"
        fitContent
        columns={isEditable ? columns : columns.filter((column) => column.key !== 'rowActions')}
        rows={drafts}
        getRowId={(row) => row.draftId}
        empty={
          <EmptyState
            size="sm"
            live
            icon={<Icon name="content_paste_off" size={32} />}
            title={t.empty.itemNoneTitle}
            description={isEditable ? t.empty.itemNoneDescription : undefined}
          />
        }
      />
    );
  };

  return (
    <section className="pane" aria-label={t.panes.items}>
      {optionsNotice}
      {banner}

      {isVersionSelected && (
        <h4 className="inspection-standard-visually-hidden">
          {t.versionSection.itemsTitle(drafts.length)}
        </h4>
      )}

      {listSlot()}
    </section>
  );
};
