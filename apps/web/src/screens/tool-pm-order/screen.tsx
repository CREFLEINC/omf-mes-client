import {
  AlertBanner,
  Breadcrumb,
  Button,
  Checkbox,
  Chip,
  DatePicker,
  EmptyState,
  PageHeader,
  Progress,
  Skeleton,
  TextField,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useMemo, useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListTable } from '../../patterns/list-table';
import type { StatusWord } from '../../patterns/status-words';

import {
  FilterMoreButton,
  HiddenFilterChips,
  type HiddenFilterChip,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { createLocalKey } from '../../patterns/local-key';
import { ScreenHeader } from '../../patterns/screen-header';
import { FieldLabel } from './field-label';
import { LoadErrorBanner } from './load-error-banner';
import { lookupNote, usePlantOptions, useUserOptions } from './lookups';
import {
  EMPTY_DRAFT,
  hasErrors,
  toCreateBody,
  validateDraft,
  type DraftErrors,
  type ToolOrderDraft,
} from './order-draft';
import { PageNav } from './page-nav';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import { useBulkOrderCreate, useMoldList, type MoldListQuery } from './queries';
import { SelectField } from './select-field';
import {
  dueAxisWord,
  formatCount,
  formatRatio,
  isOverLimit,
  toProgressValue,
  type MoldView,
  type SelectOption,
} from './types';
import {
  DEFAULT_FILTERS,
  readFilters,
  readPage,
  toListQuery,
  toSearchParams,
  type ToolFilters,
} from './filters';

const t = messages.toolPmOrder;

const LIST_PAGE_SIZE = 50;

type HiddenFlag = 'dueOnly' | 'withoutOpenOrder' | 'guaranteedMissing';

const EMPTY_ROWS: MoldView[] = [];

const notComputable = (value: number | null, format: (value: number) => string): string =>
  value === null ? t.table.notComputable : format(value);

export const ToolPmOrderScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);
  const plannedId = useId();
  const baseId = `${plannedId}-base`;
  const noteId = `${plannedId}-note`;

  const filters = useMemo<ToolFilters>(() => readFilters(searchParams), [searchParams]);
  const more = useFilterMore();
  const page = readPage(searchParams);
  const listQuery = useMemo<MoldListQuery>(
    () => ({
      ...toListQuery(filters, page),
      ...(pageSize === LIST_PAGE_SIZE ? {} : { size: pageSize }),
    }),
    [filters, page, pageSize],
  );

  const [selected, setSelected] = useState<number[]>([]);
  const [draft, setDraft] = useState<ToolOrderDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});

  const molds = useMoldList(listQuery);
  const plants = usePlantOptions();
  const users = useUserOptions();

  const rows = molds.data?.items ?? EMPTY_ROWS;
  const pageView = toPageView(molds.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const create = useBulkOrderCreate();

  const failedIds = create.outcomes
    .filter((outcome) => outcome.kind === 'error')
    .map((outcome) => outcome.moldId);
  const succeededCount = create.outcomes.filter((outcome) => outcome.kind === 'ok').length;

  const effectiveSelection = create.outcomes.length === 0 ? selected : failedIds;

  const toOptions = (entries: { value: string; label: string }[]): SelectOption[] =>
    entries.map((entry) => ({ value: entry.value, label: entry.label }));

  const hiddenChips: HiddenFilterChip<HiddenFlag>[] = [
    ...(filters.dueOnly ? [{ key: 'dueOnly' as const, label: t.filters.dueOnly }] : []),
    ...(filters.withoutOpenOrder
      ? [{ key: 'withoutOpenOrder' as const, label: t.filters.withoutOpenOrder }]
      : []),
    ...(filters.guaranteedMissing
      ? [{ key: 'guaranteedMissing' as const, label: t.filters.guaranteedMissing }]
      : []),
  ];

  const apply = (nextFilters: ToolFilters, nextPage = 1): void => {
    setSelected([]);
    create.reset();
    setSearchParams(toSearchParams(nextFilters, nextPage));
  };

  const submit = (): void => {
    const nextErrors = validateDraft(draft, effectiveSelection.length);

    setErrors(nextErrors);

    if (hasErrors(nextErrors)) return;

    const bodies = effectiveSelection
      .map((moldId) => rows.find((row) => row.moldId === moldId))
      .filter((mold): mold is MoldView => mold !== undefined)
      .map((mold) => ({ moldId: mold.moldId, body: toCreateBody(draft, mold) }));

    setSelected(effectiveSelection);
    create.create(bodies);
  };

  const pickColumn: Column<MoldView> = {
    key: 'pick',
    header: '',
    width: '48px',
    align: 'center',
    render: (row) => (
      <Checkbox
        checked={effectiveSelection.includes(row.moldId)}
        aria-label={row.moldCode}
        onChange={(event) => {
          create.reset();
          setSelected((current) =>
            event.target.checked
              ? [...new Set([...current, row.moldId])]
              : current.filter((id) => id !== row.moldId),
          );
        }}
      />
    ),
  };

  const columns: Column<MoldView>[] = [
    {
      key: 'mold',
      header: t.table.mold,
      render: (row) => {
        const mold = `${row.moldCode} ${row.moldName}`;
        return (
          <CutHint className="cut-hint-text" text={mold}>
            {mold}
          </CutHint>
        );
      },
    },
    {
      key: 'shotUsage',
      header: t.table.shotUsage,
      width: '168px',
      align: 'end',
      render: (row) => (
        <span className="tool-pm-order-usage">
          <span className={isOverLimit(row.shotUsageRatio) ? 'figure-alert' : undefined}>
            {row.shotUsageRatio === null
              ? t.table.notComputable
              : `${formatRatio(row.shotUsageRatio)}%${isOverLimit(row.shotUsageRatio) ? ` ${'Over' satisfies StatusWord}` : ''}`}
          </span>
          {row.shotUsageRatio !== null && (
            <Progress
              className="tool-pm-order-usage-bar"
              value={toProgressValue(row.shotUsageRatio)}
              max={100}
              size="sm"
              tone={isOverLimit(row.shotUsageRatio) ? 'error' : 'primary'}
            />
          )}
        </span>
      ),
    },
    {
      key: 'currentShot',
      header: t.table.currentShot,
      width: '104px',
      align: 'end',
      render: (row) => formatCount(row.currentShotCount),
    },
    {
      key: 'guaranteed',
      header: t.table.guaranteed,
      width: '96px',
      align: 'end',
      render: (row) => notComputable(row.guaranteedShotCount, formatCount),
    },
    {
      key: 'available',
      header: t.table.available,
      width: '96px',
      align: 'end',
      render: (row) => notComputable(row.availableShotCount, formatCount),
    },
    {
      key: 'nextPm',
      header: t.table.nextPm,
      width: '104px',
      align: 'center',
      render: (row) => row.nextPmDate ?? t.table.noBaseline,
    },
    {
      key: 'dueAxis',
      header: t.table.dueAxis,
      width: '120px',
      align: 'center',
      render: (row) => <Chip size="sm">{dueAxisWord(row)}</Chip>,
    },
  ];

  return (
    <>
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />

      {molds.isError && (
        <LoadErrorBanner
          error={molds.error}
          onRetry={() => {
            void molds.refetch();
          }}
        />
      )}

      <ListDetailWorkspace
        storageKey="omf-mes:tool-pm-order"
        filter={{
          label: t.panes.filters,
          content: (
            <>
              <h2 className="pane-title">{t.panes.filters}</h2>
              <div className="filter-bar tool-pm-order-filter">
                <SelectField
                  label={t.filters.plant}
                  options={[{ value: '', label: t.filters.all }, ...toOptions(plants.entries)]}
                  value={filters.plant}
                  note={lookupNote(plants, t.filters.plantLookupFailed)}
                  placeholder={t.filters.all}
                  wide
                  onChange={(value) => {
                    apply({ ...filters, plant: value });
                  }}
                />

                <SelectField
                  label={t.filters.sort}
                  options={[
                    { value: 'SHOT_USAGE_DESC', label: t.filters.sortShotUsage },
                    { value: 'NEXT_PM_ASC', label: t.filters.sortNextPm },
                    { value: 'CODE', label: t.filters.sortCode },
                  ]}
                  value={filters.sort}
                  wide
                  onChange={(value) => {
                    apply({ ...filters, sort: value as ToolFilters['sort'] });
                  }}
                />

                <div className="field-cell field-cell-unlabeled tool-pm-order-filter-actions">
                  <div className="filter-actions">
                    {hasChangedFilters(DEFAULT_FILTERS, filters) && (
                      <Button
                        variant="outlined"
                        onClick={() => {
                          apply(DEFAULT_FILTERS);
                        }}
                      >
                        {t.filters.reset}
                      </Button>
                    )}
                    <FilterMoreButton
                      open={more.isOpen}
                      controlsId={more.id}
                      onToggle={more.toggle}
                    />
                  </div>
                </div>
              </div>

              <div id={more.id} hidden={!more.isOpen}>
                <div className="filter-bar tool-pm-order-filter-more">
                  <div className="check-group check-group-row">
                    <Checkbox
                      checked={filters.dueOnly}
                      onChange={(event) => {
                        apply({ ...filters, dueOnly: event.target.checked });
                      }}
                    >
                      {t.filters.dueOnly}
                    </Checkbox>
                    <Checkbox
                      checked={filters.withoutOpenOrder}
                      onChange={(event) => {
                        apply({ ...filters, withoutOpenOrder: event.target.checked });
                      }}
                    >
                      {t.filters.withoutOpenOrder}
                    </Checkbox>
                    <Checkbox
                      checked={filters.guaranteedMissing}
                      onChange={(event) => {
                        apply({ ...filters, guaranteedMissing: event.target.checked });
                      }}
                    >
                      {t.filters.guaranteedMissing}
                    </Checkbox>
                  </div>
                </div>
              </div>

              <HiddenFilterChips
                open={more.isOpen}
                chips={hiddenChips}
                onRemove={(key) => {
                  apply({ ...filters, [key]: false });
                }}
              />
              <p className="pane-lead">{t.filters.defaultNote}</p>
            </>
          ),
        }}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: molds.data?.page.total,
          className: 'tool-pm-order-pane',
          content: molds.isError ? null : molds.isPending ? (
            <Skeleton variant="rect" height="14rem" />
          ) : pageView.isBeyondLast ? (
            <EmptyState
              size="sm"
              live
              title={t.table.beyondLastTitle}
              description={t.table.beyondLast}
              action={
                <Button
                  variant="outlined"
                  onClick={() => {
                    apply(filters);
                  }}
                >
                  {t.table.firstPage}
                </Button>
              }
            />
          ) : (
            <>
              <ListTable
                label={t.panes.list}
                storageKey="omf-mes:tool-pm-order:columns:molds"
                columns={columns}
                rows={rows}
                getRowId={(row) => String(row.moldId)}
                lead={{ column: pickColumn, toggleOnRowClick: true }}
                empty={
                  <EmptyState
                    size="sm"
                    live
                    title={t.table.emptyTitle}
                    description={t.table.empty}
                  />
                }
              />
              <PageNav
                view={pageView}
                onChange={(nextPage) => {
                  apply(filters, nextPage);
                }}
                sizes={PAGE_SIZES}
                onChangeSize={changePageSize}
              />
            </>
          ),
        }}
        detail={{
          label: t.panes.form,
          className: 'tool-pm-order-pane tool-pm-order-form-pane',
          content: (
            <>
              <h2 className="pane-title">{t.panes.form}</h2>
              <p className="pane-lead">{t.form.selected(effectiveSelection.length)}</p>
              <p className="pane-lead">{t.form.oneOrderPerTool(effectiveSelection.length)}</p>

              {create.outcomes.length > 0 && (
                <div className="banner-slot">
                  <AlertBanner
                    variant={failedIds.length === 0 ? 'success' : 'warning'}
                    title={`${t.result.succeeded(succeededCount)} ${failedIds.length === 0 ? '' : t.result.failed(failedIds.length)}`}
                  >
                    {failedIds.length === 0 ? null : t.result.failedKept}
                  </AlertBanner>
                </div>
              )}

              <div className="form-grid tool-pm-order-form-grid">
                <div className="field-cell">
                  <FieldLabel htmlFor={plannedId} label={t.form.plannedDate} required />
                  <DatePicker
                    id={plannedId}
                    mode="single"
                    clearable
                    placeholder={messages.common.selectDate}
                    invalid={errors.plannedDate !== undefined}
                    value={draft.plannedDate === '' ? null : draft.plannedDate}
                    onChange={(value) => {
                      setDraft((prev) => ({ ...prev, plannedDate: value ?? '' }));
                    }}
                  />
                  {errors.plannedDate !== undefined && (
                    <span className="field-error">{errors.plannedDate}</span>
                  )}
                </div>

                <SelectField
                  label={t.form.assignee}
                  options={toOptions(users.entries)}
                  value={draft.assignee}
                  note={lookupNote(users, t.form.userLookupFailed)}
                  error={errors.assignee}
                  placeholder={t.form.selectPlaceholder}
                  wide
                  required
                  onChange={(value) => {
                    setDraft((prev) => ({ ...prev, assignee: value }));
                  }}
                />

                <div className="field-cell">
                  <FieldLabel htmlFor={baseId} label={t.form.baseDate} />
                  <DatePicker
                    id={baseId}
                    mode="single"
                    clearable
                    placeholder={messages.common.selectDate}
                    invalid={errors.baseDate !== undefined}
                    value={draft.baseDate === '' ? null : draft.baseDate}
                    onChange={(value) => {
                      setDraft((prev) => ({ ...prev, baseDate: value ?? '' }));
                    }}
                  />
                  <span className="field-note">{t.form.baseDateNote}</span>
                </div>

                <div className="field-cell form-grid-full">
                  <FieldLabel htmlFor={noteId} label={t.form.orderNote} />
                  <TextField
                    id={noteId}
                    value={draft.orderNote}
                    onChange={(event) => {
                      setDraft((prev) => ({ ...prev, orderNote: event.target.value }));
                    }}
                  />
                </div>
              </div>

              <h3>
                {t.form.items}
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              </h3>
              <p className="pane-lead">{t.form.itemsFreeInput}</p>

              {draft.items.map((item, index) => (
                <div key={item.key} className="filter-bar tool-pm-order-item-row">
                  <div className="field-cell">
                    <FieldLabel
                      htmlFor={`${item.key}-name`}
                      label={`${t.form.itemName} ${String(index + 1)}`}
                      required
                    />
                    <TextField
                      id={`${item.key}-name`}
                      aria-required="true"
                      value={item.name}
                      onChange={(event) => {
                        const next = event.target.value;

                        setDraft((prev) => ({
                          ...prev,
                          items: prev.items.map((row) =>
                            row.key === item.key ? { ...row, name: next } : row,
                          ),
                        }));
                      }}
                    />
                  </div>
                  <div className="field-cell field-cell-unlabeled tool-pm-order-item-actions">
                    <div className="filter-actions">
                      <Button
                        variant="text"
                        onClick={() => {
                          setDraft((prev) => ({
                            ...prev,
                            items: prev.items.filter((row) => row.key !== item.key),
                          }));
                        }}
                      >
                        {t.form.removeItem}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}

              <div className="form-actions form-actions-secondary">
                <Button
                  variant="outlined"
                  onClick={() => {
                    setDraft((prev) => ({
                      ...prev,
                      items: [...prev.items, { key: createLocalKey(), name: '' }],
                    }));
                  }}
                >
                  {t.form.addItem}
                </Button>
              </div>
              {errors.items !== undefined && <p className="pane-lead">{errors.items}</p>}

              <div className="form-actions">
                <Button
                  variant="outlined"
                  disabled={create.isSaving}
                  onClick={() => {
                    setDraft(EMPTY_DRAFT);
                    setErrors({});
                    create.reset();
                  }}
                >
                  {t.form.reset}
                </Button>
                <Button onClick={submit} disabled={create.isSaving}>
                  {create.outcomes.length > 0 && failedIds.length > 0
                    ? t.result.retryFailed
                    : t.form.submit}
                </Button>
              </div>
              {errors.selection !== undefined && <p className="pane-lead">{errors.selection}</p>}
            </>
          ),
        }}
      />
    </>
  );
};
