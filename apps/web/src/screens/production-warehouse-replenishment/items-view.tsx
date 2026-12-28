import { Button, Checkbox, Chip, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type FormEvent, type ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { FilterField } from '../../patterns/filter-field';
import { ItemSelect } from '../../patterns/item-select';
import { ItemSpec } from '../../patterns/item-spec';
import { ListEmptyRow } from '../../patterns/list-empty';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { PageNav } from '../../patterns/page-nav';
import { ListAddButton } from '../../patterns/po-board';
import { Select } from '../../patterns/select';
import type { ReplenishmentItem, ReplenishmentSettings } from './api-types';
import type { ItemFilters } from './filters';
import { ItemDialog } from './items-dialog';
import { sourceOptions, useItemList, useWarehouses } from './queries';
import { STATUS_TONE, formatQty } from './types';

const t = messages.productionWarehouseReplenishment;
const ti = t.items;
const ta = t.autoSettings;

type ItemConditions = Pick<ItemFilters, 'item' | 'source' | 'belowOnly'>;

const EMPTY_CONDITIONS: ItemConditions = { item: '', source: '', belowOnly: false };

const conditionsOf = (filters: ItemFilters): ItemConditions => ({
  item: filters.item,
  source: filters.source,
  belowOnly: filters.belowOnly,
});

const StatusChip = ({ row }: { row: ReplenishmentItem }) =>
  row.belowPoint ? (
    <span className="replenishment-chips">
      <Chip size="sm" status="warning">
        {ti.below}
      </Chip>
      {row.inProgressQty > 0 && (
        <Chip size="sm" status={STATUS_TONE.IN_PROGRESS}>
          {t.status.IN_PROGRESS}
        </Chip>
      )}
    </span>
  ) : (
    <Chip size="sm" status="idle">
      {ti.above}
    </Chip>
  );

export interface ItemFilterBarProps {
  plantId: number;
  filters: ItemFilters;
  onSearch: (filters: ItemFilters) => void;
  trailing?: ReactNode;
}

export const ItemFilterBar = ({ plantId, filters, onSearch, trailing }: ItemFilterBarProps) => {
  const applied = conditionsOf(filters);
  const [draft, setDraft] = useState<ItemConditions>(applied);
  const [draftSource, setDraftSource] = useState(applied);
  if (JSON.stringify(draftSource) !== JSON.stringify(applied)) {
    setDraftSource(applied);
    setDraft(applied);
  }
  const warehouses = useWarehouses(plantId);
  const isChanged =
    JSON.stringify(draft) !== JSON.stringify(EMPTY_CONDITIONS) ||
    JSON.stringify(applied) !== JSON.stringify(EMPTY_CONDITIONS);
  const search = (next: ItemConditions): void => onSearch({ ...filters, ...next });
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    search(draft);
  };

  return (
    <form
      className="filter-bar replenishment-filter-row replenishment-auto-filter"
      onSubmit={submit}
    >
      <FilterField label={ti.filters.item} className="filter-field-lg">
        {(id) => (
          <ItemSelect
            id={id}
            aria-label={ti.filters.item}
            placeholder={t.common.all}
            includeInactive
            value={draft.item === '' ? null : draft.item}
            onChange={(value) => setDraft({ ...draft, item: value })}
          />
        )}
      </FilterField>
      <FilterField label={ti.filters.source} className="filter-field-place">
        {(id) => (
          <Select
            id={id}
            value={draft.source}
            options={[
              { value: '', label: t.common.all },
              ...sourceOptions(warehouses.data ?? [], ''),
            ]}
            onChange={(value) => setDraft({ ...draft, source: value })}
          />
        )}
      </FilterField>
      <div className="replenishment-filter-check">
        <Checkbox
          checked={draft.belowOnly}
          onChange={(event) => search({ ...draft, belowOnly: event.target.checked })}
        >
          {ti.filters.belowOnly}
        </Checkbox>
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button type="submit">{t.common.search}</Button>
          {isChanged && (
            <Button
              variant="outlined"
              onClick={() => {
                setDraft(EMPTY_CONDITIONS);
                search(EMPTY_CONDITIONS);
              }}
            >
              {t.common.reset}
            </Button>
          )}
        </div>
      </div>
      {trailing}
    </form>
  );
};

export interface ManagedItemsSectionProps {
  plantId: number;
  settings: ReplenishmentSettings;
  filters: ItemFilters;
  page: number;
  onPage: (page: number) => void;
  pageSize: number;
  pageSizes: readonly number[];
  onPageSize: (size: number) => void;
}

export const ManagedItemsSection = ({
  plantId,
  settings,
  filters,
  page,
  onPage,
  pageSize,
  pageSizes,
  onPageSize,
}: ManagedItemsSectionProps) => {
  const [editing, setEditing] = useState<ReplenishmentItem | 'new' | null>(null);
  const list = useItemList(plantId, filters, page, true, pageSize);
  const warehouses = useWarehouses(plantId);
  const filtered = JSON.stringify(conditionsOf(filters)) !== JSON.stringify(EMPTY_CONDITIONS);

  const body = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.data === undefined) return <Skeleton variant="rect" height="10rem" />;
    const total = list.data.page.total;
    return (
      <>
        <div className="replenishment-table-scroll replenishment-box">
          <table
            className="replenishment-table is-wrap-head replenishment-items-table"
            aria-label={ti.listLabel}
          >
            <colgroup>
              <col style={{ width: '2.75rem' }} />
              <col style={{ width: '7.5rem' }} />
              <col />
              <col style={{ width: '9rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '2.75rem' }} />
              <col style={{ width: '7rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '6rem' }} />
              <col style={{ width: '5rem' }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" rowSpan={2}>
                  {ti.columns.no}
                </th>
                <th scope="colgroup" colSpan={3}>
                  {ti.groups.item}
                </th>
                <th scope="colgroup" colSpan={3}>
                  {ti.groups.basis}
                </th>
                <th scope="colgroup">{ti.groups.source}</th>
                <th scope="colgroup" colSpan={4}>
                  {ti.groups.stock}
                </th>
                <th scope="col" rowSpan={2}>
                  {ti.columns.status}
                </th>
                <th scope="col" rowSpan={2}>
                  {ti.columns.action}
                </th>
              </tr>
              <tr>
                <th scope="col">{ti.columns.itemCode}</th>
                <th scope="col">{ti.columns.itemName}</th>
                <th scope="col">{messages.common.itemSpec}</th>
                <th scope="col">{ti.columns.point}</th>
                <th scope="col">{ti.columns.target}</th>
                <th scope="col">{ti.columns.uom}</th>
                <th scope="col">{ti.columns.source}</th>
                <th scope="col">{ti.columns.available}</th>
                <th scope="col">{ti.columns.planned}</th>
                <th scope="col">{ti.columns.usable}</th>
                <th scope="col">{ti.columns.inProgress}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.length === 0 ? (
                <ListEmptyRow
                  colSpan={14}
                  title={filtered ? ti.emptyFiltered : ti.empty}
                  description={filtered ? messages.common.listEmptyHint : ti.emptyHint}
                />
              ) : null}
              {list.data.items.map((row, index) => (
                <tr key={row.replenishmentItemId}>
                  <td data-align="end">{(page - 1) * pageSize + index + 1}</td>
                  <td data-align="start" className="replenishment-code">
                    {row.itemCode}
                  </td>
                  <td data-align="start">
                    <CutHint className="cut-hint-text" text={row.itemName}>
                      {row.itemName}
                    </CutHint>
                  </td>
                  <td data-align="start">
                    <ItemSpec of={{ itemId: row.itemId }} />
                  </td>
                  <td data-align="center">{formatQty(row.reorderPointQty)}</td>
                  <td data-align="center">{formatQty(row.targetQty)}</td>
                  <td data-align="center">{row.uomCode}</td>
                  <td data-align="start">
                    <CutHint
                      className="cut-hint-text"
                      text={`${row.sourceWarehouseCode} ${row.sourceWarehouseName}`}
                    >{`${row.sourceWarehouseCode} ${row.sourceWarehouseName}`}</CutHint>
                  </td>
                  <td data-align="center">{formatQty(row.availableQty)}</td>
                  <td data-align="center">{formatQty(row.plannedQty)}</td>
                  <td data-align="center">{formatQty(row.usableQty)}</td>
                  <td data-align="center">
                    {row.inProgressQty > 0 ? formatQty(row.inProgressQty) : t.common.none}
                  </td>
                  <td>
                    <StatusChip row={row} />
                  </td>
                  <td data-align="center" className="replenishment-action-cell">
                    <Button
                      variant="outlined"
                      size="sm"
                      className="replenishment-edit-button"
                      leadingIcon={<Icon name="edit" size={14} aria-hidden />}
                      aria-label={ti.editLabel(row.itemCode)}
                      onClick={() => setEditing(row)}
                    >
                      {ti.edit}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.data.items.length === 0 ? null : (
          <PageNav
            meta={{ page, size: pageSize, total }}
            sizes={pageSizes}
            buttonSize="md"
            onChangePage={onPage}
            onChangeSize={onPageSize}
          />
        )}
      </>
    );
  };

  return (
    <section className="replenishment-section" aria-label={ti.listLabel}>
      <div className="replenishment-section-head">
        <h3 className="replenishment-section-title">{ta.managedTitle}</h3>
        {list.data !== undefined && !list.isError && (
          <span className="replenishment-section-count">
            {messages.common.paneList.count(list.data.page.total)}
          </span>
        )}
        <span className="replenishment-section-actions">
          <ListAddButton label={ti.addTarget} onClick={() => setEditing('new')} />
        </span>
      </div>
      {body()}
      {editing !== null && (
        <ItemDialog
          item={editing === 'new' ? null : editing}
          settings={settings}
          warehouses={warehouses.data ?? []}
          {...(filters.warehouse === '' ? {} : { defaultWarehouseId: Number(filters.warehouse) })}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
};
