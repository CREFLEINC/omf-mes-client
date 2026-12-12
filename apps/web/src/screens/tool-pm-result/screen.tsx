import {
  AlertBanner,
  Breadcrumb,
  Button,
  Checkbox,
  Chip,
  DatePicker,
  EmptyState,
  PageHeader,
  Skeleton,
  TextField,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListTable } from '../../patterns/list-table';
import type { StatusWord } from '../../patterns/status-words';
import { SaveErrorBanner } from '../../patterns/master';
import { PLANT_UTC_OFFSET_MINUTES } from '../../patterns/plant-time';
import { ScreenHeader } from '../../patterns/screen-header';
import { FieldLabel } from './field-label';
import { LoadErrorBanner } from './load-error-banner';
import { lookupNote, useOrderOptions, useToolOptions, useUserOptions } from './lookups';
import { PageNav } from './page-nav';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import {
  EMPTY_DRAFT,
  hasErrors,
  toCreateBody,
  validateDraft,
  type DraftErrors,
  type ToolResultDraft,
} from './result-draft';
import { PAGE_SIZE, useToolDetail, useToolResultCreate, useToolResults } from './queries';
import { SelectField } from './select-field';
import {
  formatCount,
  formatMoment,
  toToolView,
  type SelectOption,
  type ToolResultView,
} from './types';

const t = messages.toolPmResult;

const EMPTY_ROWS: ToolResultView[] = [];

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

export const ToolPmResultScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(PAGE_SIZE);
  const startedId = useId();
  const finishedId = `${startedId}-finished`;
  const noteId = `${startedId}-note`;
  const vendorId = `${startedId}-vendor`;

  const toolParam = searchParams.get('tool') ?? '';
  const moldId = isPositiveInteger(toolParam) ? Number(toolParam) : null;

  const pageParam = searchParams.get('page') ?? '';
  const page = isPositiveInteger(pageParam) ? Number(pageParam) : 1;

  const [draft, setDraft] = useState<ToolResultDraft>({ ...EMPTY_DRAFT, tool: toolParam });
  const [errors, setErrors] = useState<DraftErrors>({});

  const [saved, setSaved] = useState(false);

  const tools = useToolOptions();
  const users = useUserOptions();
  const orders = useOrderOptions(moldId);
  const detail = useToolDetail(moldId);
  const results = useToolResults(moldId, page, pageSize);

  const create = useToolResultCreate(moldId, () => {
    setSaved(true);
    setDraft({ ...EMPTY_DRAFT, tool: toolParam });
    setErrors({});
    void detail.refetch();
  });

  const tool = detail.data === undefined ? null : toToolView(detail.data);
  const rows = results.data?.items ?? EMPTY_ROWS;
  const pageView = results.data === undefined ? null : toPageView(results.data.page, rows.length);

  const startedError = errors.startedAt ?? create.fieldErrors.startedAt;
  const finishedError = errors.finishedAt ?? create.fieldErrors.finishedAt;

  const goToPage = (next: number): void => {
    const params = new URLSearchParams(searchParams);

    params.set('page', String(next));
    setSearchParams(params);
  };

  const toOptions = (entries: { value: string; label: string }[]): SelectOption[] =>
    entries.map((entry) => ({ value: entry.value, label: entry.label }));

  const selectTool = (value: string): void => {
    const params = new URLSearchParams();

    if (value !== '') params.set('tool', value);
    setSearchParams(params);
    setDraft({ ...EMPTY_DRAFT, tool: value });
    setErrors({});
    setSaved(false);
    create.reset();
  };

  const set = (patch: Partial<ToolResultDraft>): void => {
    setSaved(false);
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const requestSave = (): void => {
    const nextErrors = validateDraft(draft);

    setErrors(nextErrors);

    if (hasErrors(nextErrors)) return;

    create.write(toCreateBody(draft, PLANT_UTC_OFFSET_MINUTES));
  };

  const columns: Column<ToolResultView>[] = [
    {
      key: 'startedAt',
      header: t.table.startedAt,
      width: '144px',
      align: 'center',
      render: (row) => formatMoment(row.startedAt),
    },
    {
      key: 'finishedAt',
      header: t.table.finishedAt,
      width: '144px',
      align: 'center',
      render: (row) =>
        row.finishedAt === null ? ('Active' satisfies StatusWord) : formatMoment(row.finishedAt),
    },
    {
      key: 'resultNote',
      header: t.table.resultNote,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.resultNote}>
          {row.resultNote}
        </CutHint>
      ),
    },
    {
      key: 'reset',
      header: t.table.reset,
      width: '88px',
      align: 'center',
      render: (row) =>
        row.resetCounter ? <Chip size="sm">{t.table.reset}</Chip> : t.table.notAvailable,
    },
    {
      key: 'shots',
      header: t.table.shotBefore,
      width: '128px',
      align: 'end',
      render: (row) =>
        row.shotCountBeforeReset === null
          ? t.table.notAvailable
          : formatCount(row.shotCountBeforeReset),
    },
    {
      key: 'shotAfter',
      header: t.table.shotAfter,
      width: '96px',
      align: 'end',
      render: (row) =>
        row.shotCountAfterReset === null
          ? t.table.notAvailable
          : formatCount(row.shotCountAfterReset),
    },
    {
      key: 'closed',
      header: t.table.closed,
      width: '88px',
      align: 'center',
      render: (row) =>
        row.closed ? <Chip size="sm">{'Closed' satisfies StatusWord}</Chip> : t.table.notAvailable,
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

      <ListDetailWorkspace
        storageKey="omf-mes:tool-pm-result"
        filter={{
          label: t.panes.tool,
          content: (
            <>
              <h2 className="pane-title">{t.panes.tool}</h2>
              <div className="filter-bar tool-pm-result-tool-grid">
                <SelectField
                  label={t.tool.select}
                  options={toOptions(tools.entries)}
                  value={draft.tool}
                  note={lookupNote(tools, t.tool.lookupFailed)}
                  error={errors.tool ?? create.fieldErrors.targetId}
                  placeholder={t.tool.selectPlaceholder}
                  wide
                  required
                  onChange={selectTool}
                />
                {tool !== null && (
                  <>
                    <div className="field-cell tool-pm-result-fact">
                      <span className="field-label">{t.tool.currentShot}</span>
                      <span>{formatCount(tool.currentShotCount)}</span>
                    </div>
                    <div className="field-cell tool-pm-result-fact">
                      <span className="field-label">{t.tool.guaranteed}</span>
                      <span>
                        {tool.guaranteedShotCount === null
                          ? t.tool.notComputable
                          : formatCount(tool.guaranteedShotCount)}
                      </span>
                    </div>
                  </>
                )}
              </div>
              {detail.isError && <p className="pane-lead">{t.tool.lockFailed}</p>}
              {moldId !== null && detail.isPending && (
                <p className="pane-lead">{t.tool.loadingLock}</p>
              )}
            </>
          ),
        }}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: pageView?.total,
          className: 'tool-pm-result-pane',
          content: (
            <>
              {moldId === null ? (
                <EmptyState
                  size="sm"
                  title={t.table.selectToolTitle}
                  description={t.table.selectTool}
                />
              ) : results.isError ? (
                <LoadErrorBanner
                  error={results.error}
                  onRetry={() => {
                    void results.refetch();
                  }}
                />
              ) : results.isPending ? (
                <Skeleton variant="rect" height="10rem" />
              ) : (
                <ListTable
                  label={t.panes.list}
                  storageKey="omf-mes:tool-pm-result:columns:results"
                  columns={columns}
                  rows={rows}
                  getRowId={(row) => String(row.maintenanceResultId)}
                  empty={
                    <EmptyState
                      size="sm"
                      live
                      title={t.table.emptyTitle}
                      description={t.table.empty}
                    />
                  }
                />
              )}
              {pageView !== null && (
                <PageNav
                  view={pageView}
                  onChange={goToPage}
                  sizes={PAGE_SIZES}
                  onChangeSize={changePageSize}
                />
              )}
            </>
          ),
        }}
        detail={{
          label: t.panes.form,
          className: 'tool-pm-result-pane tool-pm-result-form-pane',
          content: (
            <>
              <h2 className="pane-title">{t.panes.form}</h2>
              <SaveErrorBanner error={create.error} />
              {saved && (
                <AlertBanner
                  variant="success"
                  onDismiss={() => {
                    setSaved(false);
                  }}
                  dismissLabel={messages.common.close}
                >
                  {t.form.saved}
                </AlertBanner>
              )}

              <div className="form-grid tool-pm-result-form-grid">
                <SelectField
                  label={t.form.order}
                  options={[{ value: '', label: t.form.orderNone }, ...toOptions(orders.entries)]}
                  value={draft.order}
                  note={t.form.orderNote}
                  placeholder={t.form.orderNone}
                  wide
                  onChange={(value) => {
                    set({ order: value });
                  }}
                />

                <div className="field-cell">
                  <FieldLabel htmlFor={startedId} label={t.form.startedAt} required />
                  <DatePicker
                    id={startedId}
                    mode="single"
                    clearable
                    placeholder={messages.common.selectDate}
                    invalid={startedError !== undefined}
                    value={draft.startedAt === '' ? null : draft.startedAt}
                    onChange={(value) => {
                      set({ startedAt: value ?? '' });
                    }}
                  />
                  {startedError !== undefined && (
                    <span className="field-error">{startedError}</span>
                  )}
                </div>

                <div className="field-cell">
                  <FieldLabel htmlFor={finishedId} label={t.form.finishedAt} />
                  <DatePicker
                    id={finishedId}
                    mode="single"
                    clearable
                    placeholder={messages.common.selectDate}
                    invalid={finishedError !== undefined}
                    value={draft.finishedAt === '' ? null : draft.finishedAt}
                    onChange={(value) => {
                      set({ finishedAt: value ?? '' });
                    }}
                  />
                  <span className="field-note">{t.form.finishedAtNote}</span>
                  {finishedError !== undefined && (
                    <span className="field-error">{finishedError}</span>
                  )}
                </div>

                <div className="field-cell form-grid-full">
                  <FieldLabel htmlFor={noteId} label={t.form.resultNote} required />
                  <TextField
                    id={noteId}
                    aria-required="true"
                    value={draft.resultNote}
                    error={errors.resultNote ?? create.fieldErrors.resultNote}
                    onChange={(event) => {
                      set({ resultNote: event.target.value });
                    }}
                  />
                </div>

                <div className="field-cell field-cell-unlabeled check-group">
                  <Checkbox
                    checked={draft.isOutsourced}
                    onChange={(event) => {
                      set({
                        isOutsourced: event.target.checked,
                        performer: event.target.checked ? '' : draft.performer,
                        vendorName: event.target.checked ? draft.vendorName : '',
                      });
                    }}
                  >
                    {t.form.outsourced}
                  </Checkbox>
                </div>

                <SelectField
                  label={t.form.performer}
                  options={toOptions(users.entries)}
                  value={draft.performer}
                  note={lookupNote(users, t.form.userLookupFailed)}
                  error={errors.performer ?? create.fieldErrors.performedByUserId}
                  placeholder={t.form.selectPlaceholder}
                  disabled={draft.isOutsourced}
                  wide
                  required={!draft.isOutsourced}
                  onChange={(value) => {
                    set({ performer: value });
                  }}
                />

                <div className="field-cell">
                  <FieldLabel
                    htmlFor={vendorId}
                    label={t.form.vendorName}
                    required={draft.isOutsourced}
                  />
                  <TextField
                    id={vendorId}
                    aria-required={draft.isOutsourced ? 'true' : undefined}
                    value={draft.vendorName}
                    disabled={!draft.isOutsourced}
                    error={errors.vendorName ?? create.fieldErrors.outsourceVendorName}
                    helperText={t.form.vendorNote}
                    onChange={(event) => {
                      set({ vendorName: event.target.value });
                    }}
                  />
                </div>
              </div>

              <h3>{t.form.parts}</h3>
              <p className="pane-lead">{t.form.partsLocked}</p>
              <p className="pane-lead">{t.form.partsMechanism}</p>

              <div className="form-actions">
                <Button
                  variant="outlined"
                  disabled={create.isSaving}
                  onClick={() => {
                    setDraft({ ...EMPTY_DRAFT, tool: toolParam });
                    setErrors({});
                    setSaved(false);
                    create.reset();
                  }}
                >
                  {t.form.reset}
                </Button>
                {create.isSaving && (
                  <p className="field-note form-actions-secondary">{t.form.saving}</p>
                )}
                <Button
                  onClick={requestSave}
                  disabled={
                    create.isSaving || moldId === null || detail.isPending || detail.isError
                  }
                >
                  {t.form.submit}
                </Button>
              </div>
            </>
          ),
        }}
      />
    </>
  );
};
