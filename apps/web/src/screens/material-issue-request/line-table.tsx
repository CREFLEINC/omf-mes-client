import { Chip, type Column, EmptyState, IconButton, Table, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { ItemSelect } from '../../patterns/item-select';
import { itemSpecColumn } from '../../patterns/item-spec';
import { Select } from '../../patterns/select';
import { isOutsideBom } from './bom-origin';
import type { ItemLookupResult, LookupResult } from './lookups';
import type { MaterialIssueLineDraft, SelectOption } from './types';
import { lineFieldId, readQty, type LineFieldName } from './validation';

const t = messages.materialIssueRequest;

const WIDTH = {
  requiredQty: '96px',
  issuedQty: '96px',
  shortageQty: '96px',
  requestedQty: '136px',
  uom: '160px',
  rowActions: '64px',
} as const;

export interface LineTableProps {
  rows: MaterialIssueLineDraft[];
  errors: Record<string, string>;
  itemLookup: ItemLookupResult;
  itemNameSources: ReadonlyMap<string, LookupSource>;
  uomLookup: LookupResult;
  uomOptions: SelectOption[];
  isLocked?: boolean;
  onPatch: (key: string, patch: Partial<Omit<MaterialIssueLineDraft, 'key'>>) => void;
  onRemove: (key: string) => void;
  sourceOf?: (row: MaterialIssueLineDraft) => LineSource | null;
  isBomEmpty?: boolean;
}

export interface LineSource {
  warehouse: string | null;
  remaining: number | null;
}

const readOnlyQty = (value: number | null): string =>
  value === null ? t.values.empty : String(value);

export const LineTable = ({
  rows,
  errors,
  itemLookup,
  itemNameSources,
  uomLookup,
  uomOptions,
  isLocked = false,
  onPatch,
  onRemove,
  sourceOf,
  isBomEmpty = false,
}: LineTableProps) => {
  const errorOf = (row: MaterialIssueLineDraft, field: LineFieldName): string | undefined =>
    errors[lineFieldId(row.key, field)];

  const columns: Column<MaterialIssueLineDraft>[] = [
    {
      key: 'item',
      header: (
        <>
          {t.lineTable.item}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </>
      ),
      render: (row, rowIndex) => (
        <div className="field-cell">
          {row.origin === 'shortage' ? (
            <span>
              {lookupDisplayLabel(itemNameSources.get(row.itemId) ?? itemLookup, row.itemId)}
            </span>
          ) : (
            <ItemSelect
              size="sm"
              includeInactive
              value={row.itemId === '' ? null : row.itemId}
              invalid={errorOf(row, 'itemId') !== undefined}
              disabled={isLocked}
              aria-label={t.lineTable.itemLabel(rowIndex + 1)}
              onChange={(value) => {
                onPatch(row.key, { itemId: value });
              }}
              onItemChange={(item) => {
                onPatch(row.key, { uomId: String(item.baseUomId) });
              }}
            />
          )}
          {row.itemId !== '' && isOutsideBom(row) && (
            <Chip variant="status" status="warning" size="sm">
              {t.warnings.outsideBom}
            </Chip>
          )}
        </div>
      ),
    },
    itemSpecColumn((row) => ({ itemId: row.itemId === '' ? null : Number(row.itemId) })),
    {
      key: 'requiredQty',
      header: t.lineTable.requiredQty,
      align: 'center',
      width: WIDTH.requiredQty,
      render: (row) => readOnlyQty(row.requiredQty),
    },
    {
      key: 'issuedQty',
      header: t.lineTable.issuedQty,
      align: 'center',
      width: WIDTH.issuedQty,
      render: (row) => readOnlyQty(row.issuedQty),
    },
    {
      key: 'shortageQty',
      header: t.lineTable.shortageQty,
      align: 'center',
      width: WIDTH.shortageQty,
      render: (row) => readOnlyQty(row.shortageQty),
    },
    {
      key: 'requestedQty',
      header: t.lineTable.requestedQty,
      align: 'center',
      width: WIDTH.requestedQty,
      render: (row, rowIndex) => (
        <TextField
          size="sm"
          fullWidth
          inputMode="decimal"
          aria-label={t.lineTable.requestedQtyLabel(rowIndex + 1)}
          value={row.requestedQty}
          disabled={isLocked || row.conversionUnavailable}
          error={
            row.conversionUnavailable
              ? '환산 비율이 없습니다. 배포 확인에서 환산 비율을 등록한 뒤 다시 불러와 주세요.'
              : errorOf(row, 'requestedQty')
          }
          onChange={(event) => {
            onPatch(row.key, { requestedQty: event.target.value });
          }}
        />
      ),
    },
    ...(sourceOf === undefined
      ? []
      : ([
          {
            key: 'sourceWarehouse',
            header: t.lineTable.sourceWarehouse,
            render: (row) => {
              const source = sourceOf(row);
              if (source === null) return t.values.empty;
              return source.warehouse ?? t.lineTable.noStockedWarehouse;
            },
          },
          {
            key: 'remainingQty',
            header: t.lineTable.remainingQty,
            align: 'center',
            render: (row) => {
              const source = sourceOf(row);
              if (source === null || source.remaining === null) return t.values.empty;
              const read = readQty(row.requestedQty);
              const over = read.kind === 'qty' ? read.value - source.remaining : 0;
              return (
                <span className="material-issue-request-remaining">
                  {String(source.remaining)}
                  {over > 0 && (
                    <Chip
                      size="sm"
                      status="warning"
                      aria-label={t.lineTable.overRemainingLabel(String(over))}
                    >
                      {t.lineTable.overRemaining(String(over))}
                    </Chip>
                  )}
                </span>
              );
            },
          },
        ] satisfies Column<MaterialIssueLineDraft>[])),
    {
      key: 'uom',
      header: (
        <>
          {t.lineTable.uom}
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </>
      ),
      width: WIDTH.uom,
      align: 'center',
      render: (row, rowIndex) =>
        row.origin === 'shortage' ? (
          <span>{lookupDisplayLabel(uomLookup, row.uomId)}</span>
        ) : (
          <Select
            size="sm"
            options={uomOptions}
            value={row.uomId === '' ? null : row.uomId}
            invalid={errorOf(row, 'uomId') !== undefined}
            disabled={isLocked}
            aria-label={t.lineTable.uomLabel(rowIndex + 1)}
            onChange={(value) => {
              onPatch(row.key, { uomId: value });
            }}
          />
        ),
    },
    {
      key: 'rowActions',
      header: t.lineTable.rowActions,
      align: 'center',
      width: WIDTH.rowActions,
      render: (row, rowIndex) => (
        <IconButton
          icon="delete"
          size="sm"
          aria-label={t.actions.removeLine(rowIndex + 1)}
          disabled={isLocked}
          onClick={() => {
            onRemove(row.key);
          }}
        />
      ),
    },
  ];

  return (
    <div className="wide-table material-issue-request-table">
      <Table
        density="compact"
        columns={columns}
        rows={rows}
        getRowId={(row) => row.key}
        caption={t.panes.lines}
        empty={
          <EmptyState
            size="sm"
            live
            title={isBomEmpty ? t.empty.noBomLinesTitle : t.empty.noLinesTitle}
            description={isBomEmpty ? t.empty.noBomLinesDescription : t.empty.noLinesDescription}
          />
        }
      />
    </div>
  );
};
