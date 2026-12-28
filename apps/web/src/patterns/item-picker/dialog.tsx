import {
  AlertBanner,
  Button,
  Checkbox,
  type Column,
  Dialog,
  Icon,
  Table,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { ListEmpty } from '../list-empty';
import { Select } from '../select';
import { type TabPageSize, TAB_PAGE_SIZES } from '../client-page';
import { PageNav } from '../page-nav';
import { itemSpecColumn } from '../item-spec';
import {
  ITEM_PAGE_SIZE,
  useItemAvailability,
  useItemSearch,
  useItemTypeOptions,
  type AvailabilityState,
  type ItemRow,
} from './queries';

const t = messages.itemPicker;

export interface ItemPickerDialogProps {
  multiple: boolean;
  defaultItemTypeCode?: string;
  excludeItemTypeCodes?: readonly string[];
  addedItemIds?: readonly number[];
  onClose: () => void;
  onConfirm: (items: ItemRow[]) => void;
  includeInactive?: boolean;
  showAvailability?: boolean;
  confirmLabel?: string;
  hasRouting?: boolean;
  productionPlantId?: number;
  compact?: boolean;
  emptyText?: string;
  initialKeyword?: string;
  pageNav?: boolean;
}

const describeAvailability = (state: AvailabilityState): string => {
  switch (state.kind) {
    case 'loading':
      return t.availability.loading;
    case 'failed':
      return t.availability.failed;
    case 'qty':
      return state.value.toLocaleString('ko-KR');
  }
};

export const ItemPickerDialog = ({
  multiple,
  defaultItemTypeCode = '',
  excludeItemTypeCodes = [],
  addedItemIds = [],
  onClose,
  onConfirm,
  includeInactive = false,
  showAvailability = true,
  confirmLabel,
  hasRouting = false,
  productionPlantId,
  compact = false,
  emptyText,
  initialKeyword = '',
  pageNav = false,
}: ItemPickerDialogProps) => {
  const keywordId = useId();
  const typeId = useId();

  const [keyword, setKeyword] = useState(initialKeyword);
  const [submitted, setSubmitted] = useState(initialKeyword);
  const [itemTypeCode, setItemTypeCode] = useState(defaultItemTypeCode);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<TabPageSize>(ITEM_PAGE_SIZE);
  const [picked, setPicked] = useState<ItemRow[]>([]);

  const types = useItemTypeOptions(true);
  const searchTypeCode =
    itemTypeCode === '' && excludeItemTypeCodes.length > 0 && types.data !== undefined
      ? types.data
          .map((option) => option.code)
          .filter((code) => !excludeItemTypeCodes.includes(code))
          .join(',')
      : itemTypeCode;
  const search = useItemSearch(
    submitted,
    searchTypeCode,
    page,
    includeInactive,
    hasRouting,
    size,
    productionPlantId,
  );
  const rows = search.data?.rows ?? [];
  const total = search.data?.total ?? 0;
  const availabilityOf = useItemAvailability(showAvailability ? rows.map((row) => row.itemId) : []);

  const submit = (): void => {
    setPage(1);
    setSubmitted(keyword.trim());
  };

  const toggle = (row: ItemRow): void => {
    setPicked((prev) => {
      const without = prev.filter((each) => each.itemId !== row.itemId);

      if (without.length !== prev.length) return without;

      return multiple ? [...prev, row] : [row];
    });
  };

  const typeOptions = [
    { value: '', label: t.typeAll },
    ...(types.data ?? [])
      .filter((option) =>
        productionPlantId === undefined
          ? !excludeItemTypeCodes.includes(option.code)
          : ['FINISHED', 'SEMI_FINISHED'].includes(option.code),
      )
      .map((option) => ({ value: option.code, label: option.codeName })),
  ];

  const columns: Column<ItemRow>[] = [
    {
      key: 'select',
      header: t.columns.select,
      align: 'center',
      width: '64px',
      render: (row) => (
        <Checkbox
          aria-label={row.itemCode}
          checked={picked.some((each) => each.itemId === row.itemId)}
          onChange={() => {
            toggle(row);
          }}
        />
      ),
    },
    {
      key: 'itemTypeCode',
      header: t.columns.itemType,
      align: 'center',
      width: '128px',
      render: (row) =>
        types.data?.find((option) => option.code === row.itemTypeCode)?.codeName ??
        row.itemTypeCode,
    },
    {
      key: 'itemCode',
      header: t.columns.itemCode,
      width: '160px',
      render: (row) => row.itemCode,
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      render: (row) => (
        <span>
          {row.itemName}
          {row.isActive ? '' : ` · ${t.inactive}`}
          {addedItemIds.includes(row.itemId) ? ` · ${t.alreadyAdded}` : ''}
        </span>
      ),
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    ...(showAvailability
      ? [
          {
            key: 'availableQty',
            header: t.columns.availableQty,
            align: 'center' as const,
            width: '112px',
            render: (row: ItemRow) => describeAvailability(availabilityOf(row.itemId)),
          },
        ]
      : []),
  ];

  const from = (page - 1) * size + 1;
  const to = Math.min(page * size, total);
  const hasNext = page * size < total;

  return (
    <Dialog
      className="dialog-icon-search"
      open
      size="lg"
      closeOnBackdropClick={false}
      showCloseButton={!compact}
      title={t.title}
      onClose={onClose}
      footer={
        <>
          {!compact && (
            <span className="field-note">
              {picked.length === 0 ? t.needsSelection : t.selectedCount(picked.length)}
            </span>
          )}
          {compact && multiple && picked.length > 0 && (
            <span className="field-note">{t.selectedCount(picked.length)}</span>
          )}
          <Button variant="outlined" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button
            variant="filled"
            disabled={picked.length === 0}
            onClick={() => {
              onConfirm(picked);
            }}
          >
            {confirmLabel ?? (multiple ? t.add : t.replace)}
          </Button>
        </>
      }
    >
      <div className="item-picker-body">
        <div className="item-picker-controls">
          <div className="field-cell">
            <label className="field-label" htmlFor={typeId}>
              {t.typeLabel}
            </label>
            <Select
              id={typeId}
              options={typeOptions}
              value={itemTypeCode === '' ? null : itemTypeCode}
              placeholder={t.typeAll}
              onChange={(value) => {
                setItemTypeCode(value);
                setPage(1);
              }}
            />
          </div>

          <div className="field-cell">
            <label className="field-label" htmlFor={keywordId}>
              {t.keywordLabel}
            </label>
            <TextField
              leadingIcon={<Icon name="search" size={18} />}
              id={keywordId}
              fullWidth
              value={keyword}
              placeholder={t.keywordPlaceholder}
              onChange={(event) => {
                setKeyword(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;

                event.preventDefault();
                submit();
              }}
            />
          </div>

          <Button variant="outlined" onClick={submit}>
            {t.search}
          </Button>
        </div>

        {types.isError && (
          <div className="banner-slot">
            <AlertBanner variant="warning">{t.typeFailed}</AlertBanner>
          </div>
        )}

        {search.isError && (
          <div className="banner-slot">
            <AlertBanner variant="warning">{t.searchFailed}</AlertBanner>
          </div>
        )}

        <div
          className="item-picker-results"
          onClick={(event) => {
            const target = event.target as Element;
            if (target.closest('input, button, a, label') !== null) return;
            target
              .closest('tbody tr')
              ?.querySelector<HTMLInputElement>('input[type="checkbox"]')
              ?.click();
          }}
        >
          <Table
            columns={columns}
            rows={rows}
            getRowId={(row) => String(row.itemId)}
            empty={
              search.isPending ? (
                t.searching
              ) : search.isError ? (
                ''
              ) : (
                <ListEmpty live title={emptyText ?? t.noResult} />
              )
            }
          />
        </div>

        {pageNav ? (
          <PageNav
            meta={{ page, size, total }}
            sizes={TAB_PAGE_SIZES}
            onChangePage={setPage}
            onChangeSize={(next) => {
              setSize(next);
              setPage(1);
            }}
          />
        ) : (
          <>
            <div className="item-picker-pager">
              {total > 0 && <span className="field-note">{t.page.range(from, to, total)}</span>}
              <Button
                variant="outlined"
                disabled={page <= 1}
                onClick={() => {
                  setPage((prev) => Math.max(1, prev - 1));
                }}
              >
                {t.page.previous}
              </Button>
              <Button
                variant="outlined"
                disabled={!hasNext}
                onClick={() => {
                  setPage((prev) => prev + 1);
                }}
              >
                {t.page.next}
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
};
