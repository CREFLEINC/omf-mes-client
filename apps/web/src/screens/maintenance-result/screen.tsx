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
import { useId, useMemo, useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import { PLANT_UTC_OFFSET_MINUTES } from '../../patterns/plant-time';
import { ScreenHeader } from '../../patterns/screen-header';
import type { StatusWord } from '../../patterns/status-words';
import { FieldLabel } from './field-label';
import { LoadErrorBanner } from './load-error-banner';
import {
  lookupNote,
  useEquipmentOptions,
  useGoodsIssueOptions,
  useOrderOptions,
  useSparePartOptions,
  useUserOptions,
} from './lookups';
import { PageNav } from './page-nav';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import { useResultCreate, useResultList, type ResultListQuery } from './queries';
import {
  EMPTY_DRAFT,
  hasErrors,
  toCreateBody,
  validateDraft,
  type DraftErrors,
  type PartDraft,
  type ResultDraft,
} from './result-draft';
import { SelectField } from './select-field';
import { formatMoment, type ResultView, type SelectOption } from './types';

const t = messages.maintenanceResult;

const LIST_PAGE_SIZE = 50;

const EMPTY_ROWS: ResultView[] = [];

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

const optional = (value: string | null): string =>
  value === null || value.trim() === '' ? t.table.notAvailable : value;

export const MaintenanceResultScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);
  const startedId = useId();
  const finishedId = `${startedId}-finished`;
  const noteId = `${startedId}-note`;
  const vendorId = `${startedId}-vendor`;

  const orderFilter = searchParams.get('order') ?? '';
  const page = isPositiveInteger(searchParams.get('page') ?? '')
    ? Number(searchParams.get('page'))
    : 1;

  const listQuery = useMemo<ResultListQuery>(
    () => ({
      ...(isPositiveInteger(orderFilter) ? { maintenanceOrderId: Number(orderFilter) } : {}),
      ...(page > 1 ? { page } : {}),
      ...(pageSize === LIST_PAGE_SIZE ? {} : { size: pageSize }),
    }),
    [orderFilter, page, pageSize],
  );

  const [draft, setDraft] = useState<ResultDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [partToAdd, setPartToAdd] = useState('');

  const list = useResultList(listQuery);
  const equipments = useEquipmentOptions();
  const users = useUserOptions();
  const spareParts = useSparePartOptions();
  const goodsIssues = useGoodsIssueOptions();
  const orders = useOrderOptions();

  const create = useResultCreate(() => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
  });

  const toOptions = (entries: { value: string; label: string }[]): SelectOption[] =>
    entries.map((entry) => ({ value: entry.value, label: entry.label }));

  const rows = list.data?.items ?? EMPTY_ROWS;
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const set = (patch: Partial<ResultDraft>): void => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const setPart = (key: string, patch: Partial<PartDraft>): void => {
    setDraft((prev) => ({
      ...prev,
      parts: prev.parts.map((part) => (part.key === key ? { ...part, ...patch } : part)),
    }));
  };

  const submit = (): void => {
    const nextErrors = validateDraft(draft);

    setErrors(nextErrors);

    if (hasErrors(nextErrors)) return;

    create.write(toCreateBody(draft, PLANT_UTC_OFFSET_MINUTES));
  };

  const performerOf = (row: ResultView): string => {
    if (row.isOutsourced) return optional(row.outsourceVendorName);
    if (row.performedByUserId === null) return t.table.notAvailable;

    return optional(
      users.entries.find((entry) => entry.value === String(row.performedByUserId))?.label ?? null,
    );
  };

  const listColumns: Column<ResultView>[] = [
    {
      key: 'period',
      header: t.table.startedAt,
      align: 'center',
      width: '288px',
      render: (row) => (
        <span className="stacked-cell">
          <span>{formatMoment(row.startedAt)}</span>
          <span>{row.finishedAt === null ? t.table.ongoing : formatMoment(row.finishedAt)}</span>
        </span>
      ),
    },
    {
      key: 'resultNote',
      header: t.form.resultNote,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.resultNote}>
          {row.resultNote}
        </CutHint>
      ),
    },
    {
      key: 'performer',
      header: t.table.performer,
      width: '136px',
      render: (row) => {
        const performer = performerOf(row);

        return (
          <CutHint className="cut-hint-text" text={performer}>
            {performer}
          </CutHint>
        );
      },
    },
    {
      key: 'closed',
      header: t.table.closed,
      align: 'center',
      width: '72px',
      render: (row) =>
        row.closed ? <Chip size="sm">{'Closed' satisfies StatusWord}</Chip> : t.table.notAvailable,
    },
    {
      key: 'parts',
      header: t.table.parts,
      align: 'end',
      width: '80px',
      render: (row) => t.table.partCount(row.parts.length),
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

      {list.isError && (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      )}

      <ListDetailWorkspace
        storageKey="omf-mes:maintenance-result"
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: list.data?.page.total,
          className: 'maintenance-result-pane',
          content: (
            <>
              {list.isPending ? (
                <Skeleton variant="rect" height="10rem" />
              ) : (
                !list.isError && (
                  <>
                    <ListTable
                      label={t.panes.list}
                      storageKey="omf-mes:maintenance-result:columns:results"
                      className="maintenance-result-list-table"
                      columns={listColumns}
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
                    <PageNav
                      view={pageView}
                      onChange={(nextPage) => {
                        const params = new URLSearchParams();

                        if (orderFilter !== '') params.set('order', orderFilter);
                        if (nextPage > 1) params.set('page', String(nextPage));
                        setSearchParams(params);
                      }}
                      sizes={PAGE_SIZES}
                      onChangeSize={changePageSize}
                    />
                  </>
                )
              )}
            </>
          ),
        }}
        detail={{
          label: t.panes.form,
          className: 'maintenance-result-pane maintenance-result-form-pane',
          content: (
            <>
              <h2 className="pane-title">{t.panes.form}</h2>
              <div className="banner-slot">
                <AlertBanner variant="info" title={t.form.scopeLead} />
              </div>
              <SaveErrorBanner error={create.error} />

              <div className="form-grid maintenance-result-form-grid">
                <SelectField
                  label={t.form.target}
                  options={toOptions(equipments.entries)}
                  value={draft.target}
                  note={lookupNote(equipments, t.form.target)}
                  error={errors.target ?? create.fieldErrors.targetId}
                  placeholder={t.form.selectPlaceholder}
                  wide
                  required
                  onChange={(value) => {
                    set({ target: value });
                  }}
                />

                <SelectField
                  label={t.form.order}
                  options={[{ value: '', label: t.form.orderNone }, ...toOptions(orders.entries)]}
                  value={draft.order}
                  note={lookupNote(orders, t.form.order) ?? t.form.orderNote}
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
                    invalid={errors.startedAt !== undefined}
                    value={draft.startedAt === '' ? null : draft.startedAt}
                    onChange={(value) => {
                      set({ startedAt: value ?? '' });
                    }}
                  />
                  {errors.startedAt !== undefined && (
                    <span className="field-error">{errors.startedAt}</span>
                  )}
                </div>

                <div className="field-cell">
                  <FieldLabel htmlFor={finishedId} label={t.form.finishedAt} />
                  <DatePicker
                    id={finishedId}
                    mode="single"
                    clearable
                    placeholder={messages.common.selectDate}
                    invalid={errors.finishedAt !== undefined}
                    value={draft.finishedAt === '' ? null : draft.finishedAt}
                    onChange={(value) => {
                      set({ finishedAt: value ?? '' });
                    }}
                  />
                  <span className="field-note">{t.form.finishedAtNote}</span>
                  {errors.finishedAt !== undefined && (
                    <span className="field-error">{errors.finishedAt}</span>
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
                  note={lookupNote(users, t.form.performer)}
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

              <p className="pane-lead">{t.form.linesLocked}</p>

              <h3>{t.form.parts}</h3>
              <p className="pane-lead">{t.form.partsLead}</p>
              <p className="pane-lead">{t.form.partsNoLot}</p>
              <p className="pane-lead">{t.form.partsMasterNote}</p>

              <div className="filter-bar maintenance-result-part-picker">
                <SelectField
                  label={t.form.part}
                  options={toOptions(spareParts.entries).filter(
                    (option) => !draft.parts.some((part) => part.sparePartId === option.value),
                  )}
                  value={partToAdd}
                  note={lookupNote(spareParts, t.form.part)}
                  placeholder={t.form.selectPlaceholder}
                  wide
                  onChange={setPartToAdd}
                />
                <div className="field-cell field-cell-unlabeled maintenance-result-part-action">
                  <div className="filter-actions">
                    <Button
                      variant="outlined"
                      disabled={partToAdd === ''}
                      onClick={() => {
                        const option = spareParts.entries.find(
                          (entry) => entry.value === partToAdd,
                        );

                        setDraft((prev) => ({
                          ...prev,
                          parts: [
                            ...prev.parts,
                            {
                              key: partToAdd,
                              sparePartId: partToAdd,
                              partName: option?.label ?? partToAdd,
                              usedQty: '',
                              goodsIssueId: '',
                            },
                          ],
                        }));
                        setPartToAdd('');
                      }}
                    >
                      {t.form.addPart}
                    </Button>
                  </div>
                </div>
              </div>

              {draft.parts.map((part) => (
                <div key={part.key} className="filter-bar maintenance-result-part-row">
                  <div className="field-cell">
                    <span className="field-label">{t.form.part}</span>
                    <span>{part.partName}</span>
                  </div>
                  <div className="field-cell">
                    <FieldLabel htmlFor={`${part.key}-qty`} label={t.form.usedQty} required />
                    <TextField
                      id={`${part.key}-qty`}
                      aria-required="true"
                      value={part.usedQty}
                      inputMode="decimal"
                      onChange={(event) => {
                        setPart(part.key, { usedQty: event.target.value });
                      }}
                    />
                  </div>
                  <SelectField
                    label={t.form.goodsIssue}
                    options={[
                      { value: '', label: t.form.goodsIssueNone },
                      ...toOptions(goodsIssues.entries),
                    ]}
                    value={part.goodsIssueId}
                    note={lookupNote(goodsIssues, t.form.goodsIssue)}
                    placeholder={t.form.goodsIssueNone}
                    wide
                    onChange={(value) => {
                      setPart(part.key, { goodsIssueId: value });
                    }}
                  />
                  <div className="field-cell field-cell-unlabeled maintenance-result-part-action">
                    <div className="filter-actions">
                      <Button
                        variant="text"
                        onClick={() => {
                          setDraft((prev) => ({
                            ...prev,
                            parts: prev.parts.filter((item) => item.key !== part.key),
                          }));
                        }}
                      >
                        {t.form.removePart}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
              {errors.parts !== undefined && <p className="pane-lead">{errors.parts}</p>}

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
