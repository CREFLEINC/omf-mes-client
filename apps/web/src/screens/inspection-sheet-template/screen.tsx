import {
  AlertBanner,
  Breadcrumb,
  Button,
  type Column,
  EmptyState,
  Icon,
  Chip,
  PageHeader,
  SearchInput,
  type SortState,
  Table,
} from '@crefle/web-ui';
import type { InspectionSheetLayoutCode, InspectionSheetTemplate } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { useFitColumns } from '../../patterns/column-fit';
import { ItemSelect } from '../../patterns/item-select';
import { useColumnOrder } from '../../patterns/column-grip-order';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { useColumnWidths } from '../../patterns/column-resize';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { OaOnlyGate } from '../../patterns/oa-only-gate';
import { PageNav } from '../../patterns/page-nav';
import {
  ListAddButton,
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { Select } from '../../patterns/select';
import { useScopeBusinessUnitIds } from '../../patterns/oa-access';
import {
  PaneHeightSplitter,
  QUALITY_STANDARD_ORIENTATION_KEY,
  useSplitOrientation,
} from '../../patterns/split-orientation';
import {
  PAGE_SIZE,
  type TemplateStatusFilter,
  useBusinessUnitNames,
  useTemplate,
  useTemplates,
  useUserNames,
} from './queries';
import type { StepDraft } from './draft';
import { TemplateBasicDialog, type TemplateBasics } from './basic-dialog';
import { TemplateEditor, TemplateStatusChip } from './template-editor';
import { usePageHub } from '../../patterns/page-hub';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import './layout.css';

const t = messages.inspectionSheetTemplate;
const hubText = messages.common.inspectionHub;

const STATUSES: readonly InspectionSheetTemplate['statusCode'][] = [
  'DRAFT',
  'CONFIRMED',
  'OBSOLETE',
];

type TemplateUsage = 'all' | 'active' | 'inactive';

const isInUse = (row: InspectionSheetTemplate): boolean => row.statusCode !== 'OBSOLETE';

const INITIAL_FILTER = {
  status: '' as TemplateStatusFilter,
  itemId: null as number | null,
  layout: '' as InspectionSheetLayoutCode | '',
  material: '',
  usage: 'active' as TemplateUsage,
  page: 1,
  size: PAGE_SIZE,
};

const conditionsOf = (filter: typeof INITIAL_FILTER) => ({
  status: filter.status,
  itemId: filter.itemId,
  layout: filter.layout,
  material: filter.material,
  usage: filter.usage,
});

type FoldedKey = 'layout' | 'status';

type Opened =
  { kind: 'new'; basics: TemplateBasics; seq: number } | { kind: 'existing'; id: number } | null;

interface InspectionSheetTemplateScreenProps {
  typeSelect?: ReactNode;
  startBasics?: TemplateBasics;
}

export const InspectionSheetTemplateScreen = ({
  typeSelect,
  startBasics,
}: InspectionSheetTemplateScreenProps) => (
  <OaOnlyGate title={t.title} breadcrumbRoot={t.breadcrumbRoot}>
    <InspectionSheetTemplateScreenBody typeSelect={typeSelect} startBasics={startBasics} />
  </OaOnlyGate>
);

const InspectionSheetTemplateScreenBody = ({
  typeSelect,
  startBasics,
}: InspectionSheetTemplateScreenProps) => {
  const hub = usePageHub();
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:inspection-sheet-template:split', 0.4);
  const layout = useSplitOrientation(QUALITY_STANDARD_ORIENTATION_KEY);
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.inspectionStandard.panes.listCollapse,
    expandLabel: messages.inspectionStandard.panes.listExpand,
    detail: split.detail,
    layout: layout.control,
  };
  const statusId = useId();
  const usageId = useId();
  const more = useFilterMore();
  const [statusInput, setStatusInput] = useState<TemplateStatusFilter>('');
  const [modelInput, setModelInput] = useState<{ itemId: number; label: string } | null>(null);
  const [layoutInput, setLayoutInput] = useState<InspectionSheetLayoutCode | ''>('');
  const [materialInput, setMaterialInput] = useState('');
  const modelSelectId = useId();
  const layoutFilterId = useId();
  const [filter, setFilter] = useState<{
    status: TemplateStatusFilter;
    itemId: number | null;
    layout: InspectionSheetLayoutCode | '';
    material: string;
    usage: TemplateUsage;
    page: number;
    size: number;
  }>(INITIAL_FILTER);
  const [sort, setSort] = useState<SortState | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilter((prev) =>
        prev.material === materialInput ? prev : { ...prev, material: materialInput, page: 1 },
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [materialInput]);
  const [opened, setOpened] = useState<Opened>(() =>
    startBasics === undefined ? null : { kind: 'new', basics: startBasics, seq: Date.now() },
  );
  const startsEditing = useRef(startBasics !== undefined);
  useEffect(() => {
    if (startsEditing.current) {
      startsEditing.current = false;
      return;
    }
    if (split.collapsed) split.toggleCollapsed();
  }, [filter.status, filter.itemId, filter.layout, filter.material, filter.usage]);
  const [isCreating, setIsCreating] = useState(false);
  const [stepCode, setStepCode] = useState<StepDraft['stepCode'] | null>(null);
  const open = (next: Opened) => {
    setOpened(next);
    setStepCode(null);
  };

  const list = useTemplates('', filter.itemId);
  const detail = useTemplate(opened?.kind === 'existing' ? opened.id : null);
  const [editorSource, setEditorSource] = useState(detail.data);
  const [editorRevision, setEditorRevision] = useState(0);
  if (detail.data !== editorSource) {
    setEditorSource(detail.data);
    setEditorRevision((revision) => revision + 1);
  }
  const businessUnits = useBusinessUnitNames();
  const materialKeyword = filter.material.trim().toLowerCase();
  const hiddenChips = [
    ...(filter.layout === ''
      ? []
      : [
          {
            key: 'layout' as const,
            label: t.list.chipLayout(t.layouts[filter.layout] ?? filter.layout),
            removeLabel: t.list.chipRemoveLayout,
          },
        ]),
    ...(filter.status === ''
      ? []
      : [
          {
            key: 'status' as const,
            label: t.list.chipStatus(t.statuses[filter.status] ?? filter.status),
            removeLabel: t.list.chipRemoveStatus,
          },
        ]),
  ];
  const removeHiddenFilter = (key: FoldedKey) => {
    if (key === 'layout') setLayoutInput('');
    else setStatusInput('');
    setFilter((prev) => ({ ...prev, [key]: '', page: 1 }));
  };
  const isChanged = hasChangedFilters(
    conditionsOf(INITIAL_FILTER),
    {
      status: statusInput,
      itemId: modelInput?.itemId ?? null,
      layout: layoutInput,
      material: materialInput,
      usage: filter.usage,
    },
    conditionsOf(filter),
  );
  const hasFilter =
    filter.layout !== '' ||
    materialKeyword !== '' ||
    filter.status !== '' ||
    filter.itemId !== null ||
    filter.usage !== 'active';
  const latestByItem = new Map<number, InspectionSheetTemplate>();
  for (const row of list.data ?? []) {
    const prev = latestByItem.get(row.itemId);
    if (prev === undefined || row.templateVersion > prev.templateVersion) {
      latestByItem.set(row.itemId, row);
    }
  }
  const itemRows = [...latestByItem.values()].filter(
    (row) =>
      (filter.layout === '' || row.formLayoutCode === filter.layout) &&
      (materialKeyword === '' ||
        (row.materialText ?? '').toLowerCase().includes(materialKeyword)) &&
      (filter.status === '' || row.statusCode === filter.status),
  );
  const filtered = itemRows.filter(
    (row) => filter.usage === 'all' || (filter.usage === 'active') === isInUse(row),
  );
  const sorted =
    sort === null
      ? filtered
      : [...filtered].sort((left, right) => {
          const order = (left.confirmedAt ?? '').localeCompare(right.confirmedAt ?? '');
          return sort.direction === 'ascending' ? order : -order;
        });
  const rows = sorted.slice((filter.page - 1) * filter.size, filter.page * filter.size);
  const userNameOf = useUserNames(rows.map((row) => row.confirmedBy));
  const scopeIds = useScopeBusinessUnitIds();
  const names = businessUnits.data ?? new Map<number, string>();

  const openedItemId = detail.data?.itemId ?? null;
  const itemVersions = useTemplates('', openedItemId, openedItemId !== null);
  const columns: Column<InspectionSheetTemplate>[] = [
    {
      key: 'model',
      header: t.columns.itemCode,
      width: '140px',
      render: (row) => (
        <button
          type="button"
          className="inspection-sheet-template-open"
          title={`${row.itemCode} ${row.itemName}`}
          aria-label={t.list.openRow(row.itemCode)}
          aria-current={row.itemId === openedItemId ? 'true' : undefined}
          onClick={() => {
            if (row.itemId === openedItemId) {
              open(null);
              return;
            }
            open({ kind: 'existing', id: row.inspectionSheetTemplateId });
          }}
        >
          <span className="inspection-sheet-template-open-code">{row.itemCode}</span>
        </button>
      ),
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      render: (row) => <span title={row.itemName}>{row.itemName}</span>,
    },
    {
      key: 'layout',
      align: 'center',
      header: t.columns.layout,
      width: '96px',
      render: (row) => t.layouts[row.formLayoutCode] ?? row.formLayoutCode,
    },
    {
      key: 'status',
      align: 'center',
      header: t.columns.status,
      width: '80px',
      render: (row) => <TemplateStatusChip size="sm" statusCode={row.statusCode} />,
    },
    {
      key: 'usage',
      align: 'center',
      header: t.columns.usage,
      width: '88px',
      render: (row) => (
        <Chip variant="status" size="sm" status={isInUse(row) ? 'success' : 'idle'}>
          {isInUse(row) ? t.list.usageActive : t.list.usageInactive}
        </Chip>
      ),
    },
    {
      key: 'material',
      header: t.columns.material,
      width: '120px',
      render: (row) => row.materialText ?? '',
    },
    {
      key: 'confirmedBy',
      header: t.columns.confirmedBy,
      width: '112px',
      render: (row) =>
        row.confirmedBy === null ? '' : (userNameOf(row.confirmedBy) ?? String(row.confirmedBy)),
    },
    {
      key: 'confirmedAt',
      align: 'center',
      header: t.columns.confirmedAt,
      sortable: true,
      width: '152px',
      render: (row) => (
        <span className="inspection-sheet-template-date">
          {row.confirmedAt === null ? '' : (formatPlantDateTime(row.confirmedAt) ?? '')}
        </span>
      ),
    },
  ];

  const ordered = useColumnOrder('omf-mes:inspection-sheet-template:columns:list:order', columns);
  const resizable = useColumnWidths('omf-mes:inspection-sheet-template:columns:list', ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  return (
    <>
      {hub === null && (
        <PageHeader
          title={t.title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}
      <section ref={aboveRef} className="pane inspection-sheet-template-search" role="search">
        <form
          className="filter-bar"
          onSubmit={(event) => {
            event.preventDefault();
            setFilter((prev) => ({
              ...prev,
              status: statusInput,
              itemId: modelInput?.itemId ?? null,
              layout: layoutInput,
              material: materialInput,
              page: 1,
            }));
          }}
        >
          {typeSelect}
          <div className="field-cell search-select-cell">
            <label className="field-label" htmlFor={modelSelectId}>
              {t.list.model}
            </label>
            <ItemSelect
              id={modelSelectId}
              selectedOption={
                modelInput === null
                  ? null
                  : { value: String(modelInput.itemId), label: modelInput.label }
              }
              leadingOptions={[{ value: '', label: t.list.all }]}
              value={modelInput === null ? '' : String(modelInput.itemId)}
              placeholder={t.list.all}
              onItemChange={(picked) => {
                setModelInput({
                  itemId: picked.itemId,
                  label: `${picked.itemCode} ${picked.itemName}`,
                });
                setFilter((prev) => ({ ...prev, itemId: picked.itemId, page: 1 }));
              }}
              onChange={(value) => {
                if (value !== '') return;
                setModelInput(null);
                setFilter((prev) => ({ ...prev, itemId: null, page: 1 }));
              }}
            />
          </div>
          <SearchInput
            label={t.list.material}
            placeholder={t.list.materialPlaceholder}
            value={materialInput}
            clearLabel={t.list.materialClear}
            onChange={(event) => setMaterialInput(event.target.value)}
            onSearch={() => setFilter((prev) => ({ ...prev, material: materialInput, page: 1 }))}
            onClear={() => setMaterialInput('')}
          />
          <div className="field-cell inspection-sheet-template-status-filter">
            <label className="field-label" htmlFor={usageId}>
              {t.list.usageSelect}
            </label>
            <Select
              id={usageId}
              options={[
                { value: 'all', label: t.list.statusAll },
                { value: 'active', label: t.list.usageActive },
                { value: 'inactive', label: t.list.usageInactive },
              ]}
              value={filter.usage}
              onChange={(value) => {
                const usage = value as TemplateUsage;
                setFilter((prev) => ({ ...prev, usage, page: 1 }));
              }}
            />
          </div>
          <div className="filter-actions field-cell-unlabeled">
            <Button type="submit" variant="filled">
              {messages.common.search}
            </Button>
            {isChanged && (
              <Button
                variant="outlined"
                onClick={() => {
                  setStatusInput('');
                  setModelInput(null);
                  setLayoutInput('');
                  setMaterialInput('');
                  setFilter((prev) => ({ ...INITIAL_FILTER, size: prev.size }));
                }}
              >
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
        </form>
        <div id={more.id} className="inspection-standard-filter-more" hidden={!more.isOpen}>
          <div className="filter-bar">
            <div className="field-cell inspection-sheet-template-status-filter">
              <label className="field-label" htmlFor={layoutFilterId}>
                {t.list.layout}
              </label>
              <Select
                id={layoutFilterId}
                options={[
                  { value: '', label: t.list.layoutAll },
                  ...(['OP', 'PP'] as const).map((code) => ({
                    value: code,
                    label: t.layouts[code] ?? code,
                  })),
                ]}
                value={layoutInput}
                onChange={(value) => {
                  const layout = value as InspectionSheetLayoutCode | '';
                  setLayoutInput(layout);
                  setFilter((prev) => ({ ...prev, layout, page: 1 }));
                }}
              />
            </div>
            <div className="field-cell inspection-sheet-template-status-filter">
              <label className="field-label" htmlFor={statusId}>
                {t.list.status}
              </label>
              <Select
                id={statusId}
                options={[
                  { value: '', label: t.list.statusAll },
                  ...STATUSES.map((code) => ({ value: code, label: t.statuses[code] ?? code })),
                ]}
                value={statusInput}
                onChange={(value) => {
                  const status = value as TemplateStatusFilter;
                  setStatusInput(status);
                  setFilter((prev) => ({ ...prev, status, page: 1 }));
                }}
              />
            </div>
          </div>
        </div>
        <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={removeHiddenFilter} />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split inspection-standard-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section
          className="pane inspection-sheet-template-list-pane quality-standard-list-pane"
          aria-label={t.list.heading}
        >
          <PaneListHead
            title={t.list.heading}
            collapse={{
              ...listCollapse,
              count: list.data === undefined ? undefined : sorted.length,
            }}
            action={<ListAddButton label={t.list.addTarget} onClick={() => setIsCreating(true)} />}
          />
          {list.isError && (
            <AlertBanner variant="error">
              {t.list.loadFailed}{' '}
              <Button size="sm" variant="text" onClick={() => void list.refetch()}>
                {t.list.retry}
              </Button>
            </AlertBanner>
          )}
          <div
            ref={fit.ref}
            className="inspection-queue-table inspection-standard-table-box inspection-sheet-template-rows"
            style={resizable.style}
            onClick={(event) => {
              const target = event.target as Element;
              if (target.closest('button, a, input, select, textarea') !== null) return;
              target
                .closest('tbody tr')
                ?.querySelector<HTMLButtonElement>('.inspection-sheet-template-open')
                ?.click();
            }}
          >
            <Table
              caption={<span className="inspection-sheet-template-caption">{t.list.caption}</span>}
              density="compact"
              columns={fit.columns}
              rows={rows}
              sort={sort}
              onSortChange={(next) => {
                setSort(next);
                setFilter((prev) => ({ ...prev, page: 1 }));
              }}
              getRowId={(row) => String(row.inspectionSheetTemplateId)}
              empty={
                <EmptyState
                  size="sm"
                  live
                  icon={list.isPending ? undefined : <PaneEmptyIcon name="assignment" />}
                  title={
                    list.isPending
                      ? t.list.loading
                      : hasFilter || (list.data?.length ?? 0) > 0
                        ? t.list.emptyFiltered
                        : t.list.empty
                  }
                />
              }
            />
          </div>
          {list.data !== undefined && (
            <PageNav
              meta={{ page: filter.page, size: filter.size, total: sorted.length }}
              buttonSize="md"
              onChangePage={(page) => setFilter((prev) => ({ ...prev, page }))}
              onChangeSize={(size) => setFilter((prev) => ({ ...prev, size, page: 1 }))}
            />
          )}
        </section>

        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={{ ...listCollapse, count: list.data === undefined ? undefined : sorted.length }}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={hubText.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        <div className="inspection-sheet-template-detail quality-standard-detail">
          {opened === null && (
            <section className="pane">
              <EmptyState
                size="sm"
                icon={
                  <span className="inspection-standard-empty-icon">
                    <Icon name="assignment" size={20} />
                  </span>
                }
                title={t.list.selectTitle}
                description={t.list.selectHint}
              />
            </section>
          )}
          {opened?.kind === 'new' && (
            <TemplateEditor
              key={`new-${opened.seq}`}
              template={null}
              initialBasics={opened.basics}
              businessUnitIds={scopeIds}
              businessUnitNames={names}
              stepCode={stepCode}
              onStepChange={setStepCode}
              onOpened={(id) => setOpened({ kind: 'existing', id })}
              onClose={() => open(null)}
            />
          )}
          {opened?.kind === 'existing' && detail.isError && (
            <AlertBanner variant="error">{t.editor.loadFailed}</AlertBanner>
          )}
          {opened?.kind === 'existing' && detail.isPending && (
            <p className="field-note">{t.editor.loading}</p>
          )}
          {opened?.kind === 'existing' && detail.data !== undefined && (
            <TemplateEditor
              key={`${opened.id}-${String(editorRevision)}`}
              template={detail.data}
              versions={itemVersions.data ?? []}
              onSelectVersion={(id) => open({ kind: 'existing', id })}
              businessUnitIds={scopeIds}
              businessUnitNames={names}
              stepCode={stepCode}
              onStepChange={setStepCode}
              onOpened={(id) => setOpened({ kind: 'existing', id })}
              onClose={() => open(null)}
            />
          )}
        </div>
      </div>
      {isCreating && (
        <TemplateBasicDialog
          initial={{
            templateCode: '',
            templateName: '',
            itemId: null,
            itemLabel: '',
            businessUnitId: scopeIds[0] ?? null,
            formLayoutCode: 'OP',
          }}
          businessUnitIds={scopeIds}
          businessUnitNames={names}
          onCancel={() => setIsCreating(false)}
          onConfirm={(basics) => {
            setIsCreating(false);
            open({ kind: 'new', basics, seq: Date.now() });
          }}
        />
      )}
    </>
  );
};
