import type { ItemProductionLine } from '@omf-mes/api-client';
import { Button, Checkbox, type Column, EmptyState, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { BoardFrame } from '../../patterns/board-frame';
import { CutHint } from '../../patterns/cut-hint';
import {
  FilterMoreButton,
  HiddenFilterChips,
  type HiddenFilterChip,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import { PAGE_SIZES, PageNav } from '../../patterns/page-nav';
import { ListAddButton } from '../../patterns/po-board';
import { toApiError } from '../../patterns/request';
import { UsageChip } from '../../patterns/usage-chip';
import type { CodeOption } from './code-options';
import { DetailNotSelected, ItemLineDetailHead } from './detail-panes';
import {
  ItemLineDialog,
  type ItemLineFormValues,
  emptyItemLineValues,
  itemLineErrors,
  itemLineValuesOf,
} from './item-line-dialog';
import { ItemLineImportDialog } from './item-line-import-dialog';
import {
  type ItemLineFilters,
  defaultItemLineFilters,
  useCreateItemLine,
  useItemLineList,
  useUpdateItemLine,
} from './item-line-queries';
import { flagText, lineNameOf } from './item-line-text';
import { LoadErrorBanner } from './load-error-banner';
import { FIRST_PAGE, type ListPaging } from './queries';
import { SelectField } from './select-field';
import './item-line.css';

const t = messages.equipmentMaster.itemLines;

interface DraftFilters {
  productionLineId: string;
  itemId: string;
}

type HiddenFlag = 'includeInactive';

interface DialogState {
  target: ItemProductionLine | null;
}

const hasAnyFilter = (filters: ItemLineFilters): boolean =>
  filters.productionLineId !== '' || filters.itemId !== '' || filters.includeInactive;

const priorityOf = (text: string): number => Number(text.trim());

const remarksOf = (text: string): string | null => (text.trim() === '' ? null : text.trim());

export interface ItemLinesViewProps {
  plantId: string;
  plantName: string;
  enabled: boolean;
  lineOptions: CodeOption[];
  activeLineOptions: CodeOption[];
  splitter: { label: string; collapseLabel: string; expandLabel: string };
}

export const ItemLinesView = ({
  plantId,
  plantName,
  enabled,
  lineOptions,
  activeLineOptions,
  splitter,
}: ItemLinesViewProps) => {
  const toast = useToast();
  const more = useFilterMore();
  const itemFieldId = useId();
  const [filters, setFilters] = useState<ItemLineFilters>(defaultItemLineFilters);
  const [draft, setDraft] = useState<DraftFilters>({ productionLineId: '', itemId: '' });
  const [paging, setPaging] = useState<ListPaging>(FIRST_PAGE);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [values, setValues] = useState<ItemLineFormValues>(emptyItemLineValues());
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    setFilters(defaultItemLineFilters);
    setDraft({ productionLineId: '', itemId: '' });
    setPaging(FIRST_PAGE);
    setSelectedId(null);
  }, [plantId]);

  const list = useItemLineList(plantId, filters, paging, enabled);
  const rows = list.data?.items ?? [];
  const selected = rows.find((row) => row.itemProductionLineId === selectedId) ?? null;

  const create = useCreateItemLine((created) => {
    setDialog(null);
    setSelectedId(created.itemProductionLineId);
    toast.show({ variant: 'success', description: t.created });
  });
  const update = useUpdateItemLine(() => {
    setDialog(null);
    toast.show({ variant: 'success', description: t.updated });
  });
  const write = dialog?.target === null ? create : update;

  const applyFilters = (next: ItemLineFilters): void => {
    setFilters(next);
    setPaging((current) => (current.page === 1 ? current : { ...current, page: 1 }));
  };

  const applyDraft = (): void => applyFilters({ ...filters, ...draft });

  const resetAll = (): void => {
    setDraft({ productionLineId: '', itemId: '' });
    applyFilters(defaultItemLineFilters);
  };

  const openCreate = (): void => {
    create.reset();
    setClientErrors({});
    setValues(emptyItemLineValues(filters.productionLineId));
    setDialog({ target: null });
  };

  const openEdit = (row: ItemProductionLine): void => {
    update.reset();
    setClientErrors({});
    setValues(itemLineValuesOf(row));
    setDialog({ target: row });
  };

  const changeValues = (patch: Partial<ItemLineFormValues>): void => {
    setValues((current) => ({ ...current, ...patch }));
    setClientErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch)) delete next[key];
      return next;
    });
    for (const key of Object.keys(patch)) write.clearFieldError(key);
  };

  const save = (): void => {
    if (dialog === null) return;
    const errors = itemLineErrors(values);
    setClientErrors(errors);
    if (Object.keys(errors).length > 0) return;

    if (dialog.target === null) {
      create.write({
        plantId: Number(plantId),
        itemId: Number(values.itemId),
        productionLineId: Number(values.productionLineId),
        isDefault: values.isDefault,
        priorityNo: priorityOf(values.priorityNo),
        remarks: remarksOf(values.remarks),
      });
      return;
    }

    update.write({
      target: dialog.target,
      body: {
        productionLineId: Number(values.productionLineId),
        isDefault: values.isDefault,
        priorityNo: priorityOf(values.priorityNo),
        isActive: values.isActive,
        remarks: remarksOf(values.remarks),
      },
    });
  };

  const isChanged = hasChangedFilters(defaultItemLineFilters, { ...filters, ...draft }, filters);

  const hiddenChips: HiddenFilterChip<HiddenFlag>[] = filters.includeInactive
    ? [
        {
          key: 'includeInactive',
          label: messages.common.includeInactive,
          removeLabel: messages.equipmentMaster.equipmentFilters.chipRemoveIncludeInactive,
        },
      ]
    : [];

  const columns: Column<ItemProductionLine>[] = [
    {
      key: 'itemCode',
      header: t.fields.itemCode,
      width: '120px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.itemCode}>
          <span className="bom-tree-code">{row.itemCode}</span>
        </CutHint>
      ),
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      width: '160px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.itemName}>
          {row.itemName}
        </CutHint>
      ),
    },
    itemSpecColumn((row) => ({ itemId: row.itemId }), '140px'),
    {
      key: 'lineCode',
      header: t.fields.lineCode,
      width: '112px',
      align: 'center',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.lineCode}>
          {row.lineCode}
        </CutHint>
      ),
    },
    {
      key: 'lineName',
      header: t.fields.lineName,
      width: '140px',
      align: 'center',
      render: (row) => (
        <CutHint className="cut-hint-text" text={lineNameOf(row)}>
          {lineNameOf(row)}
        </CutHint>
      ),
    },
    {
      key: 'isDefault',
      header: t.fields.isDefault,
      width: '104px',
      align: 'center',
      render: (row) => flagText(row.isDefault),
    },
    {
      key: 'priorityNo',
      header: t.fields.priorityNo,
      width: '72px',
      align: 'center',
      render: (row) => String(row.priorityNo),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      width: '64px',
      align: 'center',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
  ];

  const emptySlot = hasAnyFilter(filters) ? (
    <EmptyState
      size="sm"
      live
      title={t.noMatchTitle}
      description={t.noMatchDescription}
      action={
        <Button variant="outlined" onClick={resetAll}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState size="sm" live title={t.emptyTitle} description={t.emptyDescription} />
  );

  const listSlot = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorBanner error={toApiError(list.error)} onRetry={() => void list.refetch()} />;
    }
    if (list.isPending) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }
    return (
      <>
        <ListTable
          label={t.listTitle}
          storageKey="omf-mes:equipment-master:columns:item-lines"
          minWidth="56rem"
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.itemProductionLineId)}
          pick={{
            columnKey: 'itemCode',
            label: (row) => t.pickLabel(row.itemCode, row.lineCode),
            currentId: selectedId === null ? null : String(selectedId),
            onPick: (row) => setSelectedId(row.itemProductionLineId),
            onUnpick: () => setSelectedId(null),
          }}
          empty={emptySlot}
        />
        <PageNav
          meta={list.data.page}
          onChangePage={(page) => setPaging((current) => ({ ...current, page }))}
          sizes={PAGE_SIZES}
          onChangeSize={(size) => setPaging({ page: 1, size })}
        />
      </>
    );
  };

  const filter = (
    <>
      <div className="filter-bar">
        <SelectField
          label={t.fields.line}
          options={[{ value: '', label: t.lineAll }, ...lineOptions]}
          value={draft.productionLineId}
          onChange={(value) => setDraft((current) => ({ ...current, productionLineId: value }))}
        />
        <div className="field-cell filter-field-md">
          <label className="field-label" htmlFor={itemFieldId}>
            {t.fields.item}
          </label>
          <ItemSelect
            id={itemFieldId}
            includeInactive
            plantId={plantId}
            leadingOptions={[{ value: '', label: t.itemPlaceholder }]}
            value={draft.itemId}
            onChange={(itemId) => setDraft((current) => ({ ...current, itemId }))}
          />
        </div>
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button onClick={applyDraft}>{messages.common.search}</Button>
            {isChanged && (
              <Button variant="outlined" onClick={resetAll}>
                {messages.common.reset}
              </Button>
            )}
            <Button variant="outlined" onClick={() => setImportOpen(true)}>
              {t.import.open}
            </Button>
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
        </div>
      </div>

      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar equipment-master-filter-more">
          <div className="equipment-master-filter-checks">
            <Checkbox
              checked={filters.includeInactive}
              onChange={(event) =>
                applyFilters({ ...filters, includeInactive: event.target.checked })
              }
            >
              {messages.common.includeInactive}
            </Checkbox>
          </div>
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={() => applyFilters({ ...filters, includeInactive: false })}
      />
    </>
  );

  const detailSlot = (): ReactNode => {
    if (selected === null) return <DetailNotSelected title={t.notSelected} />;
    return <ItemLineDetailHead row={selected} onEdit={() => openEdit(selected)} />;
  };

  const plantKnown = plantId !== '';
  const currentLineId = dialog?.target ? String(dialog.target.productionLineId) : null;
  const dialogLineOptions =
    currentLineId === null || activeLineOptions.some((option) => option.value === currentLineId)
      ? activeLineOptions
      : [...activeLineOptions, ...lineOptions.filter((option) => option.value === currentLineId)];

  return (
    <section className="equipment-master-view" aria-label={t.tabLabel}>
      <BoardFrame
        splitKey="omf-mes:equipment-master:item-lines:split"
        splitter={splitter}
        above={{
          label: messages.common.paneList.filter,
          content: <div className="pane po-board-filter">{filter}</div>,
        }}
        list={{
          label: t.listTitle,
          count: list.data !== undefined && !list.isError ? list.data.page.total : undefined,
          action: plantKnown ? <ListAddButton label={t.addTarget} onClick={openCreate} /> : null,
          content: listSlot(),
        }}
        detail={{
          label: t.detailTitle,
          content: detailSlot(),
          openKey: selectedId === null ? null : String(selectedId),
        }}
      />

      {dialog !== null && (
        <ItemLineDialog
          target={dialog.target}
          plantId={plantId}
          values={values}
          onChange={changeValues}
          fieldErrors={{ ...write.fieldErrors, ...clientErrors }}
          banner={<SaveErrorBanner error={write.error} onReload={() => void list.refetch()} />}
          lineOptions={dialogLineOptions}
          isSaving={write.isSaving}
          onSave={save}
          onClose={() => setDialog(null)}
        />
      )}

      {importOpen && (
        <ItemLineImportDialog
          plantId={plantKnown ? Number(plantId) : null}
          plantName={plantName}
          onClose={() => setImportOpen(false)}
        />
      )}
    </section>
  );
};
