import {
  Button,
  Checkbox,
  Chip,
  Dialog,
  EmptyState,
  Icon,
  SearchInput,
  Skeleton,
  useToast,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { CutHint } from '../../patterns/cut-hint';
import { DialogWidthGrip } from '../../patterns/dialog-width-grip';
import { hasChangedFilters } from '../../patterns/filter-more';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import {
  plantIdQuery,
  useMasterDataPlant,
  useOnMasterDataPlantChange,
} from '../../patterns/master-data-plant';
import { PageNav } from '../../patterns/page-nav';
import {
  ListAddButton,
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import {
  EMPTY_FILTERS,
  LIST_PAGE_SIZES,
  readFilters,
  readSelected,
  toSearchParams,
  type ListPageSize,
} from './filters';
import { isDirty, splitRowErrors, toReplaceBody, type GridDraft } from './grid-draft';
import { LoadErrorBanner } from './load-error-banner';
import {
  codeSelectOptions,
  lookupNote,
  processLabelOf,
  usePlantOptions,
  useProcessOptions,
  useTerminalCodeNames,
} from './lookups';
import { PagedSelectField } from './paged-select-field';
import { ProcessSection } from './process-section';
import {
  useProcessesReplace,
  useEquipmentLabel,
  useEquipmentPages,
  useWarehouseCode,
  useWarehouseLabel,
  useWarehousePages,
  useTerminalDetail,
  useTerminalProcesses,
  useLocateTerminal,
  useTerminals,
  useNextTerminalCode,
  useTerminalActivate,
  useTerminalDeactivate,
  useTerminalUpdate,
  useTokenIssue,
} from './queries';
import { SelectField } from './select-field';
import {
  EMPTY_TERMINAL,
  hasTerminalErrors,
  POP_TYPE,
  equipmentNeedsProcess,
  processRequired,
  codeUsesWarehouse,
  terminalCodeRule,
  toTerminalDraft,
  toUpdateBody,
  validateTerminal,
  type TerminalDraft,
  type TerminalErrors,
} from './terminal-draft';
import { TerminalCreateWizard } from './terminal-create-wizard';
import { TerminalForm } from './terminal-form';
import { typeIcon } from './terminal-form';
import { TokenDialog } from './token-dialog';
import {
  formatMoment,
  showsOperatingStatus,
  statusTextOf,
  type SelectOption,
  type TerminalView,
  type TokenView,
} from './types';
import './layout.css';

const t = messages.terminalProcessMap;
const EMPTY_ROWS: TerminalView[] = [];
const EMPTY_GRID: GridDraft = [];

type FormMode = 'closed' | 'create' | 'edit';

export const TerminalProcessMapScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readFilters(searchParams);
  const selectedId = readSelected(searchParams);

  const [search, setSearch] = useState(filters.q);
  const searchRef = useFitPlaceholderWidth(t.filters.searchPlaceholder);
  const [formMode, setFormMode] = useState<FormMode>('closed');
  const [terminalDraft, setTerminalDraft] = useState<TerminalDraft>(EMPTY_TERMINAL);
  const [terminalErrors, setTerminalErrors] = useState<TerminalErrors>({});
  const [gridEdit, setGridEdit] = useState<GridDraft | null>(null);
  const [editAnyProcess, setEditAnyProcess] = useState(false);
  const processNoteId = useId();
  const [token, setToken] = useState<TokenView | null>(null);
  const toast = useToast();
  const notify = (description: string): void => {
    toast.show({ variant: 'success', description });
  };

  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:terminal-process-map:split:v2', 0.69);
  const layout = useSplitOrientation('omf-mes:terminal-process-map:split-orientation');
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    detail: split.detail,
    layout: layout.control,
  };
  const sentProcessIds = useRef<number[]>([]);
  const [editedSinceSave, setEditedSinceSave] = useState<ReadonlySet<number>>(new Set());

  const plants = usePlantOptions();
  const processes = useProcessOptions();
  const codeNames = useTerminalCodeNames();

  const [autoCode, setAutoCode] = useState<string | null>(null);
  const draftWarehouseCode = useWarehouseCode(
    formMode === 'create' && codeUsesWarehouse(terminalDraft.terminalTypeCode)
      ? terminalDraft.warehouse
      : '',
  );
  const codeRule = terminalCodeRule(terminalDraft.terminalTypeCode, draftWarehouseCode);
  const codeSuggestion = useNextTerminalCode(
    formMode === 'create' ? codeRule.prefix : '',
    codeRule.digits,
  );
  if (
    formMode === 'create' &&
    codeSuggestion !== null &&
    codeSuggestion !== autoCode &&
    (terminalDraft.terminalCode === '' || terminalDraft.terminalCode === autoCode)
  ) {
    setAutoCode(codeSuggestion);
    setTerminalDraft({ ...terminalDraft, terminalCode: codeSuggestion });
    setTerminalErrors(({ terminalCode: _filled, ...rest }) => rest);
  }

  const plant = useMasterDataPlant();
  const divisionPlantId = plant.plantIds === null ? '' : plant.plantId;
  const plantFixed = plant.plantIds?.size === 1;
  const terminals = useTerminals(filters, divisionPlantId, !plant.isChecking);
  const takesMany = (terminals.data?.items ?? []).some((row) => row.warehouses !== null);
  const locateTerminal = useLocateTerminal();
  const listPaneRef = useRef<HTMLElement>(null);
  const [revealId, setRevealId] = useState<number | null>(null);
  const equipmentPlantId =
    plant.plantIds === null ? undefined : plantIdQuery(plant.plantId).plantId;
  const fetchEquipments = useEquipmentPages(equipmentPlantId);
  const equipmentFilterLabel = useEquipmentLabel(filters.equipment);
  const fetchWarehouses = useWarehousePages();
  const warehouseFilterLabel = useWarehouseLabel(filters.warehouse);
  const detail = useTerminalDetail(selectedId);
  const processRows = useTerminalProcesses(selectedId);

  const original = processRows.data ?? EMPTY_GRID;
  const grid = gridEdit ?? original;

  useEffect(() => {
    if (revealId === null || revealId !== selectedId) return;
    if (!(terminals.data?.items ?? []).some((row) => row.terminalId === revealId)) return;

    listPaneRef.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest' });
    setRevealId(null);
  }, [revealId, selectedId, terminals.data]);

  const [wizardKey, setWizardKey] = useState(0);

  const rowsToSave = useRef<GridDraft | null>(null);
  const processesReadAt = useRef(0);
  const [awaitingLock, setAwaitingLock] = useState(false);

  const closeEdit = (): void => {
    setFormMode('closed');
    setGridEdit(null);
    rowsToSave.current = null;
    setAwaitingLock(false);
  };

  const update = useTerminalUpdate(selectedId, terminalDraft, () => {
    if (rowsToSave.current !== null) {
      setAwaitingLock(true);
      return;
    }
    closeEdit();
    notify(t.terminal.saved);
  });

  const [isDeactivating, setDeactivating] = useState(false);
  const activate = useTerminalActivate(selectedId, () => {
    closeEdit();
    notify(t.terminal.activated);
  });
  const deactivate = useTerminalDeactivate(selectedId, () => {
    setDeactivating(false);
    notify(t.terminal.deactivated);
  });

  const replace = useProcessesReplace(selectedId, () => {
    closeEdit();
    notify(t.terminal.saved);
  });

  const sendProcesses = (rows: GridDraft): void => {
    rowsToSave.current = null;
    sentProcessIds.current = rows.map((row) => row.processId);
    setEditedSinceSave(new Set());
    replace.write(toReplaceBody(rows));
  };

  useEffect(() => {
    if (!awaitingLock || processRows.isFetching) return;
    if (processRows.dataUpdatedAt > processesReadAt.current) {
      setAwaitingLock(false);
      if (rowsToSave.current !== null) sendProcesses(rowsToSave.current);
      return;
    }
    if (processRows.errorUpdatedAt > processesReadAt.current) setAwaitingLock(false);
  });

  const issueToken = useTokenIssue(selectedId, (issued) => {
    setToken(issued);
  });

  const rows = terminals.data?.items ?? EMPTY_ROWS;
  const selected = detail.data ?? null;
  const selectedPlantLabel =
    selected === null
      ? ''
      : (plants.entries.find((entry) => entry.value === String(selected.plantId))?.label ??
        String(selected.plantId));
  const selectedWarehouseLabel = useWarehouseLabel(
    selected?.warehouseId == null ? '' : String(selected.warehouseId),
  );

  const apply = (next: Partial<typeof filters>, keepSelection: boolean): void => {
    const merged = { ...filters, ...next, page: next.page ?? 1 };

    setSearchParams(toSearchParams(merged, keepSelection ? selectedId : null));
  };

  const selectTerminal = (terminalId: number | null): void => {
    setSearchParams(toSearchParams(filters, terminalId));
    closeEdit();
    update.reset();
    replace.reset();
    issueToken.reset();
  };

  const openCreate = (): void => {
    setTerminalDraft(plantFixed ? { ...EMPTY_TERMINAL, plant: divisionPlantId } : EMPTY_TERMINAL);
    setAutoCode(null);
    setTerminalErrors({});
    setFormMode('create');
    setWizardKey((key) => key + 1);
    update.reset();
  };

  useOnMasterDataPlantChange(plant, () => {
    setFormMode('closed');
    setSearchParams(toSearchParams({ ...filters, equipment: '', warehouse: '', page: 1 }, null));
  });

  const openEdit = (): void => {
    if (selected === null) return;

    setTerminalDraft(toTerminalDraft(selected));
    setTerminalErrors({});
    setGridEdit(null);
    setEditAnyProcess(selected.isAnyProcess);
    rowsToSave.current = null;
    setFormMode('edit');
    update.reset();
    replace.reset();
  };

  const checkTerminal = (): boolean => {
    const errors = validateTerminal(terminalDraft, formMode === 'create');

    setTerminalErrors(errors);

    return !hasTerminalErrors(errors);
  };

  const editNeedsProcess =
    selected !== null &&
    selected.terminalTypeCode === POP_TYPE &&
    processRows.isSuccess &&
    processRequired(terminalDraft, editAnyProcess, grid.length);

  const submitEdit = (): void => {
    if (selected === null || editNeedsProcess || !checkTerminal()) return;

    const isPop = selected.terminalTypeCode === POP_TYPE;
    const body = toUpdateBody(terminalDraft, takesMany);
    const anyProcessChanged = isPop && editAnyProcess !== selected.isAnyProcess;
    const infoChanged =
      anyProcessChanged ||
      JSON.stringify(body) !== JSON.stringify(toUpdateBody(toTerminalDraft(selected), takesMany));
    const sendsProcesses = isPop && !editAnyProcess && isDirty(grid, original);

    if (!infoChanged && sendsProcesses) {
      sendProcesses(grid);
      return;
    }

    rowsToSave.current = sendsProcesses ? grid : null;
    processesReadAt.current = processRows.dataUpdatedAt;
    update.write(anyProcessChanged ? { ...body, isAnyProcess: editAnyProcess } : body);
  };

  const changeDraft = (patch: Partial<TerminalDraft>): void => {
    setTerminalDraft((prev) => ({ ...prev, ...patch }));
    setTerminalErrors((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([key]) => !(key in patch))),
    );
  };

  const operatingStatusOf = (terminal: TerminalView): string => {
    const text = statusTextOf(terminal, {
      unregistered: t.list.notAvailable,
      unknown: t.list.registrationUnknown,
    });

    return showsOperatingStatus(terminal) ? codeNames.status(text) : text;
  };

  const registrationText = (terminal: TerminalView): string =>
    terminal.registrationStatusCode === 'REGISTERED'
      ? t.list.yes
      : terminal.registrationStatusCode === 'UNREGISTERED'
        ? t.list.no
        : terminal.registrationStatusCode === 'NOT_APPLICABLE'
          ? t.list.registrationNotApplicable
          : t.list.registrationUnknown;

  const registrationChip = (terminal: TerminalView) => (
    <Chip
      size="sm"
      status={
        terminal.registrationStatusCode === 'REGISTERED'
          ? 'success'
          : terminal.registrationStatusCode === 'UNREGISTERED'
            ? 'error'
            : 'idle'
      }
    >
      {terminal.registrationStatusCode === 'NOT_APPLICABLE'
        ? t.list.notAvailable
        : registrationText(terminal)}
    </Chip>
  );

  const pickTerminal = (terminalId: number): void => {
    selectTerminal(terminalId === selectedId ? null : terminalId);
  };

  const columns: Column<TerminalView>[] = [
    {
      key: 'type',
      align: 'center',
      header: t.list.type,
      width: '88px',
      render: (row) => (
        <span className="terminal-map-type-cell">
          <Icon name={typeIcon(row.terminalTypeCode)} size={18} aria-hidden />
          {codeNames.type(row.terminalTypeCode)}
        </span>
      ),
    },
    {
      key: 'code',
      header: t.list.code,
      width: '152px',
      align: 'center',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.terminalCode}>
          {row.terminalCode}
        </CutHint>
      ),
    },
    {
      key: 'active',
      header: t.list.activeHeader,
      width: '60px',
      align: 'center',
      render: (row) => (
        <Chip variant="status" size="sm" status={row.isActive ? 'success' : 'error'}>
          {row.isActive ? t.list.yes : t.list.no}
        </Chip>
      ),
    },
    {
      key: 'registration',
      header: t.list.registration,
      width: '60px',
      align: 'center',
      render: (row) => registrationChip(row),
    },
    {
      key: 'equipment',
      header: t.list.equipment,
      width: '216px',
      align: 'center',
      render: (row) => {
        const label = row.equipmentLabel ?? t.list.notAvailable;
        return (
          <CutHint className="cut-hint-text" text={label}>
            {label}
          </CutHint>
        );
      },
    },
    {
      key: 'warehouse',
      header: t.list.warehouse,
      width: '260px',
      render: (row) => {
        const name =
          (row.warehouses?.length ?? 0) > 1
            ? t.list.warehouseMore(row.warehouseName ?? '', (row.warehouses?.length ?? 0) - 1)
            : (row.warehouseName ?? t.list.notAvailable);
        return (
          <CutHint className="cut-hint-text" text={name}>
            {name}
          </CutHint>
        );
      },
    },
  ];

  const serverRowErrors = splitRowErrors(replace.error, sentProcessIds.current);
  const rowErrors = new Map(
    [...serverRowErrors.rows].filter(([processId]) => !editedSinceSave.has(processId)),
  );
  const isEditSaving = update.isSaving || replace.isSaving || awaitingLock;

  const listSlot = (): ReactNode => {
    if (terminals.isError) {
      return (
        <LoadErrorBanner
          error={terminals.error}
          onRetry={() => {
            void terminals.refetch();
          }}
        />
      );
    }

    if (terminals.isPending) return <Skeleton variant="rect" height="12rem" />;

    return (
      <ListTable
        label={t.panes.list}
        storageKey="omf-mes:terminal-process-map:columns:v4"
        scrollX={false}
        orderKey="omf-mes:terminal-process-map:columns:order:v2"
        className="terminal-map-list"
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.terminalId)}
        pick={{
          columnKey: 'code',
          currentId: selectedId === null ? null : String(selectedId),
          onPick: (row) => pickTerminal(row.terminalId),
        }}
        empty={<EmptyState size="sm" live title={t.list.emptyTitle} description={t.list.empty} />}
      />
    );
  };

  const renderSettings = (): ReactNode => {
    if (selectedId === null) {
      return (
        <EmptyState
          size="sm"
          className="users-roles-pick-empty"
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="tablet_android" size={20} />
            </span>
          }
          title={
            terminals.data !== undefined && rows.length === 0
              ? t.grid.noTerminalTitle
              : t.grid.selectTerminalTitle
          }
          description={t.grid.selectTerminal}
        />
      );
    }

    if (detail.isError) {
      return (
        <LoadErrorBanner
          error={detail.error}
          onRetry={() => {
            void detail.refetch();
          }}
        />
      );
    }

    if (selected === null) return <Skeleton variant="rect" height="12rem" />;

    const processesText = selected.isAnyProcess
      ? t.terminal.allProcesses
      : processRows.isError
        ? t.grid.loadFailed
        : processRows.isPending
          ? ''
          : original.length === 0
            ? t.list.notAvailable
            : original.map((row) => processLabelOf(processes.entries, row)).join(', ');

    return (
      <>
        <section className="terminal-map-settings-block" aria-label={t.panes.terminal}>
          <div className="terminal-map-settings-head">
            <h3 className="terminal-map-settings-title">{t.panes.terminal}</h3>
            <div className="terminal-map-info-actions">
              <Button
                variant="outlined"
                size="sm"
                leadingIcon={<Icon name="edit" size={18} aria-hidden />}
                onClick={openEdit}
              >
                {t.terminal.edit}
              </Button>
              <Button
                size="sm"
                leadingIcon={<Icon name="key" size={18} aria-hidden />}
                disabled={issueToken.isSaving}
                onClick={() => {
                  issueToken.write({});
                }}
              >
                {t.token.issue}
              </Button>
            </div>
          </div>
          <SaveErrorBanner error={issueToken.error} />
          <SaveErrorBanner error={deactivate.error} />
          <SaveErrorBanner error={activate.error} />
          <table className="terminal-map-info-table">
            <tbody>
              <tr>
                <th scope="row">{t.terminal.code}</th>
                <td className="terminal-map-info-key">{selected.terminalCode}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.type}</th>
                <td>{codeNames.type(selected.terminalTypeCode)}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.status}</th>
                <td>{operatingStatusOf(selected)}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.registration}</th>
                <td>{registrationText(selected)}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.registeredAt}</th>
                <td>
                  {selected.registrationConfirmedAt === null
                    ? t.list.notAvailable
                    : formatMoment(selected.registrationConfirmedAt)}
                </td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.plant}</th>
                <td>{selectedPlantLabel}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.equipment}</th>
                <td>{selected.equipmentLabel ?? t.terminal.unassigned}</td>
              </tr>
              <tr>
                <th scope="row">{t.terminal.warehouse}</th>
                <td>
                  {selected.warehouses !== null && selected.warehouses.length > 1
                    ? selected.warehouses
                        .map((each) =>
                          each.warehouseId === selected.warehouseId
                            ? `${each.warehouseCode} (${t.terminal.warehouseMain})`
                            : each.warehouseCode,
                        )
                        .join(', ')
                    : selected.warehouseId === null
                      ? t.list.notAvailable
                      : selectedWarehouseLabel !== ''
                        ? selectedWarehouseLabel
                        : (selected.warehouseName ?? t.list.notAvailable)}
                </td>
              </tr>
              {selected.terminalTypeCode === POP_TYPE && (
                <tr>
                  <th scope="row">{t.panes.grid}</th>
                  <td>{processesText}</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      </>
    );
  };

  return (
    <>
      <div className="users-roles-workspace">
        <section
          ref={aboveRef}
          className="pane users-roles-search filter-field-surface"
          aria-label={t.panes.search}
        >
          <div className="filter-bar users-roles-filter-row">
            <SelectField
              label={t.filters.type}
              options={[
                { value: '', label: t.filters.all },
                ...codeSelectOptions(codeNames.typeLookup, filters.type),
              ]}
              value={filters.type}
              placeholder={t.filters.all}
              className="terminal-map-filter-field"
              onChange={(type) => {
                apply({ type }, true);
              }}
            />
            <div className="terminal-map-filter-field">
              <PagedSelectField
                label={t.filters.equipment}
                emptyLabel={t.filters.all}
                value={filters.equipment}
                valueLabel={equipmentFilterLabel}
                queryKey={['terminal-process-map', 'equipment-filter', equipmentPlantId]}
                fetchPage={fetchEquipments}
                onChange={(equipment) => {
                  apply({ equipment }, true);
                }}
              />
            </div>
            <div className="terminal-map-filter-field">
              <PagedSelectField
                label={t.filters.warehouse}
                emptyLabel={t.filters.all}
                value={filters.warehouse}
                valueLabel={warehouseFilterLabel}
                queryKey={['terminal-process-map', 'warehouse-filter', plant.plantId]}
                fetchPage={fetchWarehouses}
                onChange={(warehouse) => {
                  apply({ warehouse }, true);
                }}
              />
            </div>
            <SearchInput
              containerClassName={`users-roles-search-input ${FIT_PLACEHOLDER_CLASS}`}
              label={t.filters.search}
              value={search}
              placeholder={t.filters.searchPlaceholder}
              ref={searchRef}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
              onSearch={(value) => {
                apply({ q: value }, true);
              }}
              clearLabel={messages.common.clear}
            />
            <div className="field-cell field-cell-unlabeled">
              <Checkbox
                checked={filters.includeInactive}
                onChange={(event) => {
                  const includeInactive = event.target.checked;
                  apply({ includeInactive }, true);
                }}
              >
                {t.filters.includeInactive}
              </Checkbox>
            </div>
            <div className="filter-actions field-cell-unlabeled">
              <Button
                onClick={() => {
                  apply({ q: search }, true);
                }}
              >
                {t.filters.apply}
              </Button>
              {hasChangedFilters(
                { ...EMPTY_FILTERS, page: filters.page, size: filters.size },
                { ...filters, q: search },
                filters,
              ) && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setSearch('');
                    setSearchParams(
                      toSearchParams({ ...EMPTY_FILTERS, size: filters.size }, selectedId),
                    );
                  }}
                >
                  {t.filters.clear}
                </Button>
              )}
            </div>
          </div>
        </section>

        <div
          ref={splitRef}
          className={`po-board-split inspection-split users-roles-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
          style={{ ...split.style, ...layout.style }}
          data-left-collapsed={split.collapsed ? 'true' : undefined}
        >
          <section
            ref={listPaneRef}
            className="pane users-roles-list-pane"
            aria-label={t.panes.list}
          >
            <PaneListHead
              title={t.panes.list}
              collapse={{ ...listCollapse, count: terminals.data?.page.total }}
              action={<ListAddButton label={t.terminal.addTarget} onClick={openCreate} />}
            />
            <div className="users-roles-list-body">{listSlot()}</div>
            {terminals.data !== undefined && (
              <PageNav<ListPageSize>
                meta={terminals.data.page}
                sizes={LIST_PAGE_SIZES}
                buttonSize="md"
                onChangePage={(page) => {
                  apply({ page }, true);
                }}
                onChangeSize={(size) => {
                  apply({ size }, true);
                }}
              />
            )}
          </section>

          <PaneSplitter
            label={messages.common.inspectionHub.splitter}
            ratio={split.ratio}
            onChange={split.commit}
            onReset={split.reset}
            collapse={{ ...listCollapse, count: terminals.data?.page.total }}
          />
          {layout.orientation === 'column' && (
            <PaneHeightSplitter
              label={messages.common.inspectionHub.heightSplitter}
              height={layout.listHeight}
              onChange={layout.changeListHeight}
              onReset={layout.resetListHeight}
              collapse={listCollapse}
            />
          )}

          <section
            className="pane users-roles-settings terminal-map-settings"
            aria-label={t.panes.settings}
          >
            {renderSettings()}
          </section>
        </div>
      </div>

      <TerminalCreateWizard
        key={wizardKey}
        open={formMode === 'create'}
        draft={terminalDraft}
        errors={terminalErrors}
        codeIsAuto={autoCode !== null && terminalDraft.terminalCode === autoCode}
        plants={plants}
        plantFixed={plantFixed}
        processes={processes}
        codeNames={codeNames}
        takesMany={takesMany}
        onChange={changeDraft}
        validate={checkTerminal}
        onClose={(createdId, finished) => {
          setFormMode('closed');
          if (createdId === null) return;
          if (!finished) notify(t.terminal.registered);
          selectTerminal(createdId);
          setRevealId(createdId);
          if (!rows.some((row) => row.terminalId === createdId)) {
            void locateTerminal(filters, divisionPlantId, createdId)
              .then((page) => {
                if (page === null) {
                  setRevealId(null);
                  return;
                }
                setSearchParams(toSearchParams({ ...filters, page }, createdId));
              })
              .catch(() => {
                setRevealId(null);
              });
          }
        }}
      />

      <Dialog
        open={formMode === 'edit'}
        size="lg"
        title={t.terminal.edit}
        className="dialog-icon-edit terminal-map-form-dialog"
        closeOnBackdropClick={false}
        showCloseButton={false}
        onClose={closeEdit}
        footer={
          <>
            {isEditSaving && (
              <p className="field-note form-actions-secondary">{t.terminal.saving}</p>
            )}
            <Button variant="outlined" disabled={isEditSaving} onClick={closeEdit}>
              {t.terminal.cancel}
            </Button>
            <Button
              disabled={isEditSaving || editNeedsProcess}
              aria-describedby={editNeedsProcess ? processNoteId : undefined}
              onClick={submitEdit}
            >
              {t.terminal.save}
            </Button>
          </>
        }
      >
        <DialogWidthGrip
          label={t.terminal.widthGrip}
          storageKey="omf-mes:terminal-edit-dialog:width"
          minWidth={560}
        />
        <TerminalForm
          draft={terminalDraft}
          errors={terminalErrors}
          isNew={false}
          saveError={update.error}
          fieldErrors={update.fieldErrors}
          plants={plants}
          codeNames={codeNames}
          takesMany={takesMany}
          onChange={changeDraft}
          processRequired={editNeedsProcess}
          processNoteId={processNoteId}
        />
        {selected !== null && selected.terminalTypeCode === POP_TYPE && (
          <>
            <SaveErrorBanner error={serverRowErrors.rest} />
            <ProcessSection
              anyProcess={editAnyProcess}
              onAnyProcessChange={setEditAnyProcess}
              grid={grid}
              onGridChange={setGridEdit}
              processes={processes}
              rowErrors={rowErrors}
              disabled={isEditSaving}
              plantId={terminalDraft.plant === '' ? null : Number(terminalDraft.plant)}
              required={equipmentNeedsProcess(terminalDraft) && !editAnyProcess}
              load={{
                isPending: processRows.isPending,
                error: processRows.isError ? processRows.error : null,
                onRetry: () => {
                  void processRows.refetch();
                },
              }}
            />
          </>
        )}
        {selected !== null && (
          <div className="terminal-map-edit-danger">
            {selected.isActive ? (
              <Button
                variant="outlined"
                leadingIcon={<Icon name="block" size={18} aria-hidden />}
                disabled={isEditSaving || deactivate.isSaving}
                onClick={() => {
                  closeEdit();
                  setDeactivating(true);
                }}
              >
                {t.terminal.deactivateAction}
              </Button>
            ) : (
              <Button
                variant="outlined"
                leadingIcon={<Icon name="restart_alt" size={18} aria-hidden />}
                loading={activate.isSaving}
                disabled={isEditSaving || activate.isSaving}
                onClick={() => {
                  activate.write({});
                }}
              >
                {t.terminal.activate}
              </Button>
            )}
          </div>
        )}
      </Dialog>

      <TokenDialog
        token={token}
        terminalCode={selected?.terminalCode ?? ''}
        onClose={() => {
          setToken(null);
        }}
      />

      <Dialog
        className="dialog-icon-block"
        open={isDeactivating}
        size="md"
        onClose={() => {
          setDeactivating(false);
        }}
        title={t.terminal.deactivateTitle}
        closeOnBackdropClick={false}
        showCloseButton={false}
        footer={
          <>
            <Button
              variant="outlined"
              disabled={deactivate.isSaving}
              onClick={() => {
                setDeactivating(false);
              }}
            >
              {t.terminal.cancel}
            </Button>
            <Button
              loading={deactivate.isSaving}
              disabled={deactivate.isSaving}
              onClick={() => {
                deactivate.write({});
              }}
            >
              {t.terminal.deactivateConfirm}
            </Button>
          </>
        }
      >
        <div className="users-roles-worker-dialog">
          {selected !== null && (
            <div className="users-roles-worker-block">
              <span className="users-roles-worker-block-caption">
                {t.terminal.deactivateCaption}
              </span>
              <strong>{selected.terminalCode}</strong>
              <span>{t.terminal.deactivateMeta(codeNames.type(selected.terminalTypeCode))}</span>
            </div>
          )}
          <p>{t.terminal.deactivateQuestion}</p>
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
            <Icon name="warning" size={16} aria-hidden />
            {t.terminal.deactivateLead}
          </p>
        </div>
      </Dialog>
    </>
  );
};
