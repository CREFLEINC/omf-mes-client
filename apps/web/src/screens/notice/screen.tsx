import {
  AlertBanner,
  Button,
  Checkbox,
  Chip,
  DatePicker,
  Dialog,
  EmptyState,
  Icon,
  Skeleton,
  TextField,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { hasChangedFilters } from '../../patterns/filter-more';
import { InfoTip } from '../../patterns/info-tip';
import { CutHint } from '../../patterns/cut-hint';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import { PageNav } from '../../patterns/page-nav';
import type { StatusWord } from '../../patterns/status-words';
import { AckPanel, AckStateChips } from './ack-panel';
import {
  isClosable,
  isEditable,
  isPublishable,
  needsWorkOrder,
  scopeLabel,
  statusLabel,
  statusTone,
  statusWordOf,
  SCOPE_CODES,
  isSupportedScope,
} from './codes';
import {
  EMPTY_FILTERS,
  periodError,
  readFilters,
  readSelected,
  readSize,
  STATUS_TABS,
  statusTabOf,
  toSearchParams,
  withStatusTab,
  type StatusTab,
} from './filters';
import { LoadErrorBanner } from './load-error-banner';
import { useWorkOrderOptions } from './lookups';
import {
  EMPTY_DRAFT,
  newDraft,
  hasErrors,
  toCreateBody,
  toDraft,
  validateDraft,
  type DraftErrors,
  type NoticeDraft,
} from './notice-draft';
import { NoticeForm } from './notice-form';
import {
  useAcknowledge,
  useAcknowledgements,
  useNoticeClose,
  useNoticeCreate,
  useNoticeDetail,
  useNoticePublish,
  useNotices,
  useNoticeUpdate,
  useUnacknowledgedByMe,
} from './queries';
import { SelectField } from './select-field';
import {
  formatMoment,
  formatPeriod,
  type AckState,
  type NoticeView,
  type SelectOption,
} from './types';
import { ListAddButton } from '../../patterns/po-board';

const detailPeriodText = (view: NoticeView): string =>
  view.endDate === null
    ? messages.notice.detail.periodOpen(view.startDate)
    : formatPeriod(view.startDate, view.endDate, messages.notice.detail.noEndDate);

const detailPeriod = (view: NoticeView): ReactNode =>
  detailPeriodText(view)
    .split(/(\d{4}-\d{2}-\d{2})/)
    .map((part, index) =>
      index % 2 === 1 ? (
        <span key={index} className="notice-date">
          {part}
        </span>
      ) : (
        part
      ),
    );

const t = messages.notice;

const EMPTY_ROWS: NoticeView[] = [];

type FormMode = 'closed' | 'create' | 'edit';
type Confirming = 'none' | 'publish' | 'close';

const ackSummary = (notice: NoticeView): string => {
  if (!notice.acknowledgeRequired) return t.list.ackNotRequired;

  return notice.targetCount === null
    ? t.list.ackDoneOnly(notice.acknowledgedCount)
    : t.list.ackOf(notice.acknowledgedCount, notice.targetCount);
};

export const NoticeScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readFilters(searchParams);
  const selectedId = readSelected(searchParams);
  const size = readSize(searchParams);
  const invalidPeriod = periodError(filters);

  const [search, setSearch] = useState(filters.q);
  const fitSearchRef = useFitPlaceholderWidth(t.filters.searchPlaceholder);
  const [formMode, setFormMode] = useState<FormMode>('closed');
  const [draft, setDraft] = useState<NoticeDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [confirming, setConfirming] = useState<Confirming>('none');
  const [ackState, setAckState] = useState<AckState | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const workOrders = useWorkOrderOptions();
  const notices = useNotices(filters, size);
  const detail = useNoticeDetail(selectedId);
  const selected = detail.data ?? null;

  const acks = useAcknowledgements(
    selectedId,
    selected !== null && selected.acknowledgeRequired,
    false,
  );

  const create = useNoticeCreate((created) => {
    selectNotice(created.noticeId);
    setFlash(t.form.saved);
  });

  const update = useNoticeUpdate(selectedId, () => {
    setFormMode('closed');
    setFlash(t.form.saved);
  });

  const acknowledgedIdRef = useRef<number | null>(null);
  const publish = useNoticePublish(selectedId, () => {
    setConfirming('none');
    setFlash(t.detail.published);
    acknowledgedIdRef.current = selectedId;
  });

  const close = useNoticeClose(selectedId, () => {
    setConfirming('none');
    setFlash(t.detail.closed);
  });

  const acknowledge = useAcknowledge(selectedId, () => {
    void acks.refetch();
  });
  const unacknowledged = useUnacknowledgedByMe(selected);

  useEffect(() => {
    if (acknowledgedIdRef.current !== selectedId) acknowledgedIdRef.current = null;
  }, [selectedId]);

  useEffect(() => {
    if (selected === null || unacknowledged.data !== true) return;
    if (acknowledgedIdRef.current === selected.noticeId) return;

    acknowledgedIdRef.current = selected.noticeId;
    acknowledge.write({});
  }, [selected, unacknowledged.data, acknowledge]);

  const rows = notices.data?.items ?? EMPTY_ROWS;
  const emptyList = filters.unacknowledgedByMe ? (
    <EmptyState
      size="sm"
      live
      title={t.list.unacknowledgedEmptyTitle}
      description={t.list.unacknowledgedEmpty}
    />
  ) : (
    <EmptyState size="sm" live title={t.list.emptyTitle} description={t.list.empty} />
  );

  const apply = (next: Partial<typeof filters>): void => {
    setSearchParams(
      toSearchParams({ ...filters, ...next, page: next.page ?? 1 }, selectedId, size),
    );
  };

  const selectNotice = (noticeId: number | null): void => {
    setSearchParams(toSearchParams(filters, noticeId, size));
    setFormMode('closed');
    setFlash(null);
    setAckState(null);
    create.reset();
    update.reset();
    publish.reset();
    close.reset();
    acknowledge.reset();
  };

  const openCreate = (): void => {
    setDraft(newDraft());
    setErrors({});
    setFormMode('create');
    setFlash(null);
    create.reset();
    update.reset();
  };

  const openEdit = (): void => {
    if (selected === null) return;

    setDraft(toDraft(selected));
    setErrors({});
    setFormMode('edit');
    setFlash(null);
    create.reset();
    update.reset();
  };

  const submit = (): void => {
    const next = validateDraft(draft);

    setErrors(next);
    if (hasErrors(next)) return;

    const body = toCreateBody(draft);

    if (formMode === 'create') create.write(body);
    else update.write(body);
  };

  const scopeFilterOptions: SelectOption[] = SCOPE_CODES.filter(isSupportedScope).map((code) => ({
    value: code,
    label: scopeLabel(code),
  }));

  const statusTab = statusTabOf(filters);
  const baseFilters = EMPTY_FILTERS;
  const isFilterChanged = hasChangedFilters(
    baseFilters,
    { ...filters, q: search, page: 1 },
    { ...filters, page: 1 },
  );

  const searchNow = (): void => {
    if (search === filters.q && filters.page === 1) void notices.refetch();
    apply({ q: search });
  };

  const resetFilters = (): void => {
    setSearch('');
    setSearchParams(toSearchParams(baseFilters, selectedId, size));
  };

  const columns: Column<NoticeView>[] = [
    {
      key: 'title',
      header: t.list.title,
      width: '280px',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.title}>
          {row.title}
        </CutHint>
      ),
    },
    {
      key: 'status',
      header: t.list.status,
      width: '110px',
      align: 'center',
      render: (row) => (
        <Chip variant="status" size="sm" status={statusTone(row.statusCode)}>
          {statusWordOf(row.statusCode)}
        </Chip>
      ),
    },
    {
      key: 'scope',
      header: t.list.scope,
      align: 'center',
      width: '200px',
      render: (row) => {
        const scope = needsWorkOrder(row.scopeCode)
          ? `${scopeLabel(row.scopeCode)} ${row.targetWorkOrderNo ?? t.list.notAvailable}`
          : scopeLabel(row.scopeCode);
        return (
          <CutHint className="cut-hint-text" text={scope}>
            {scope}
          </CutHint>
        );
      },
    },
    {
      key: 'period',
      header: t.list.period,
      align: 'center',
      width: '220px',
      render: (row) => formatPeriod(row.startDate, row.endDate, t.detail.noEndDate),
    },
    {
      key: 'ack',
      header: t.list.ack,
      align: 'end',
      width: '120px',
      render: (row) => (row.acknowledgeRequired ? ackSummary(row) : ('N/A' satisfies StatusWord)),
    },
  ];

  const editable = selected !== null && isEditable(selected.statusCode);

  const listContent = (
    <>
      {notices.isError ? (
        <LoadErrorBanner
          error={notices.error}
          onRetry={() => {
            void notices.refetch();
          }}
        />
      ) : notices.isPending ? (
        <Skeleton variant="rect" height="12rem" />
      ) : rows.length === 0 ? (
        emptyList
      ) : (
        <ListTable
          label={t.panes.list}
          storageKey="omf-mes:notice:columns"
          className="notice-table"
          fitContent
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.noticeId)}
          pick={{
            currentId: selectedId === null ? null : String(selectedId),
            onPick: (row) => {
              selectNotice(row.noticeId);
            },
            onUnpick: () => {
              selectNotice(null);
            },
          }}
          empty={emptyList}
        />
      )}
      {notices.data !== undefined && notices.data.page.total > 0 && (
        <PageNav
          buttonSize="md"
          meta={notices.data.page}
          onChangePage={(page) => {
            apply({ page });
          }}
          onChangeSize={(nextSize) => {
            setSearchParams(toSearchParams({ ...filters, page: 1 }, selectedId, nextSize));
          }}
        />
      )}
    </>
  );

  const detailContent = (): ReactNode => {
    if (selectedId === null) {
      return (
        <EmptyState
          size="sm"
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="layers" size={20} />
            </span>
          }
          title={t.list.selectTitle}
          description={t.list.select}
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

    if (detail.isPending || selected === null) return <Skeleton variant="rect" height="10rem" />;

    return (
      <>
        <div className="notice-detail-head">
          <h2 className="pane-title">{t.panes.detail}</h2>
          <Chip variant="status" size="sm" status={statusTone(selected.statusCode)}>
            {statusLabel(selected.statusCode)}
          </Chip>
          <div className="form-actions notice-detail-actions">
            {editable && (
              <Button size="sm" variant="outlined" onClick={openEdit}>
                {t.form.edit}
              </Button>
            )}
            {isClosable(selected.statusCode) && (
              <Button
                size="sm"
                variant="outlined"
                leadingIcon={<Icon name="event_busy" size={18} />}
                disabled={close.isSaving}
                onClick={() => {
                  setConfirming('close');
                }}
              >
                {t.detail.close}
              </Button>
            )}
            {isPublishable(selected.statusCode) && (
              <Button
                size="sm"
                disabled={publish.isSaving}
                onClick={() => {
                  setConfirming('publish');
                }}
              >
                {t.detail.publish}
              </Button>
            )}
          </div>
        </div>

        <SaveErrorBanner error={publish.error ?? close.error} />
        <SaveErrorBanner error={acknowledge.error} />

        <div className="notice-detail-summary">
          <dl className="notice-detail-summary-row notice-detail-summary-key">
            <div>
              <dt className="field-label">{t.list.title}</dt>
              <dd>{selected.title}</dd>
            </div>
            <div>
              <dt className="field-label">{t.list.scope}</dt>
              <dd>
                {scopeLabel(selected.scopeCode)}
                {needsWorkOrder(selected.scopeCode) && selected.targetWorkOrderNo !== null
                  ? ` · ${selected.targetWorkOrderNo}`
                  : ''}
              </dd>
            </div>
          </dl>
          <dl className="notice-detail-summary-row">
            <div>
              <dt className="field-label">{t.detail.period}</dt>
              <dd>{detailPeriod(selected)}</dd>
            </div>
            <div>
              <dt className="field-label">{t.detail.publishedAt}</dt>
              <dd>
                {selected.publishedAt === null
                  ? t.list.notAvailable
                  : formatMoment(selected.publishedAt)}
              </dd>
            </div>
            <div>
              <dt className="field-label">{t.list.ack}</dt>
              <dd>{ackSummary(selected)}</dd>
            </div>
          </dl>
        </div>

        <div className="notice-detail-body">
          <span className="field-label">{t.form.body}</span>
          <p className="notice-body">{selected.body}</p>
        </div>
      </>
    );
  };

  const isSaving = create.isSaving || update.isSaving;

  return (
    <>
      <ListDetailWorkspace
        storageKey="omf-mes:notice"
        filter={{
          label: messages.common.paneList.filter,
          content: (
            <>
              <div className="filter-bar notice-filter">
                <div className="field-cell notice-filter-period">
                  <span className="info-label">
                    <span className="field-label">{t.filters.from}</span>
                    <InfoTip text={t.filters.periodNote} />
                  </span>
                  <DatePicker
                    mode="single"
                    clearable
                    placeholder={t.filters.datePlaceholder}
                    value={filters.overlapFrom === '' ? null : filters.overlapFrom}
                    onChange={(value) => {
                      apply({ overlapFrom: value ?? '' });
                    }}
                  />
                </div>

                <div className="field-cell notice-filter-period">
                  <span className="field-label">{t.filters.to}</span>
                  <DatePicker
                    mode="single"
                    clearable
                    placeholder={t.filters.datePlaceholder}
                    invalid={invalidPeriod !== undefined}
                    value={filters.overlapTo === '' ? null : filters.overlapTo}
                    onChange={(value) => {
                      apply({ overlapTo: value ?? '' });
                    }}
                  />
                  {invalidPeriod !== undefined && (
                    <span className="field-error">{invalidPeriod}</span>
                  )}
                </div>

                <SelectField
                  label={t.filters.statusSelect}
                  options={STATUS_TABS.map((value) => ({
                    value,
                    label: value === 'ALL' ? t.filters.statusAll : statusLabel(value),
                  }))}
                  value={statusTab}
                  onChange={(value) => {
                    apply(withStatusTab(value as StatusTab));
                  }}
                />

                <SelectField
                  label={t.filters.scope}
                  options={scopeFilterOptions}
                  value={filters.scopeCode}
                  placeholder={t.filters.scopeAll}
                  onChange={(value) => {
                    apply({ scopeCode: value });
                  }}
                />

                <TextField
                  leadingIcon={<Icon name="search" size={18} />}
                  containerClassName={FIT_PLACEHOLDER_CLASS}
                  ref={fitSearchRef}
                  label={t.filters.search}
                  value={search}
                  placeholder={t.filters.searchPlaceholder}
                  onChange={(event) => {
                    setSearch(event.target.value);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      searchNow();
                    }
                  }}
                />

                <div className="field-cell field-cell-unlabeled check-group check-group-row notice-filter-options">
                  <Checkbox
                    checked={filters.unacknowledgedByMe}
                    onChange={(event) => {
                      apply({ unacknowledgedByMe: event.target.checked });
                    }}
                  >
                    {t.filters.unacknowledgedByMe}
                  </Checkbox>
                </div>
                <div className="field-cell field-cell-unlabeled notice-filter-actions notice-filter-more">
                  <div className="filter-actions">
                    <Button onClick={searchNow}>{messages.common.search}</Button>
                    {isFilterChanged && (
                      <Button variant="outlined" onClick={resetFilters}>
                        {messages.common.reset}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </>
          ),
        }}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: notices.data?.page.total,
          add: <ListAddButton label={t.form.addTarget} onClick={openCreate} />,
          content: <>{listContent}</>,
        }}
        detail={{
          label: t.panes.detail,
          bare: true,
          content: (
            <>
              {flash !== null && (
                <div className="banner-slot">
                  <AlertBanner
                    variant="success"
                    onDismiss={() => {
                      setFlash(null);
                    }}
                    dismissLabel={messages.common.close}
                  >
                    {flash}
                  </AlertBanner>
                </div>
              )}
              <section className="pane notice-pane notice-detail">{detailContent()}</section>

              {selected !== null && selected.acknowledgeRequired && (
                <section className="pane notice-pane" aria-label={t.panes.ack}>
                  <div className="notice-ack-head">
                    <h2 className="pane-title info-label">
                      {t.ack.title}
                      {selected.acknowledgeRequired && <InfoTip text={t.ack.workerNote} />}
                      {selected.acknowledgeRequired && selected.targetCount === null && (
                        <InfoTip text={t.ack.noDenominator} />
                      )}
                    </h2>
                    <AckStateChips
                      rows={acks.data?.items}
                      value={ackState}
                      onChange={setAckState}
                    />
                  </div>
                  <AckPanel
                    required={selected.acknowledgeRequired}
                    stateFilter={ackState}
                    isPending={acks.isPending}
                    isError={acks.isError}
                    error={acks.error}
                    data={acks.data}
                    onRetry={() => {
                      void acks.refetch();
                    }}
                  />
                </section>
              )}
            </>
          ),
        }}
      />

      <Dialog
        className={formMode === 'edit' ? 'dialog-icon-edit' : 'dialog-icon-add'}
        open={formMode !== 'closed'}
        onClose={() => {
          if (!isSaving) setFormMode('closed');
        }}
        size="lg"
        title={formMode === 'edit' ? t.form.edit : t.form.create}
        closeOnBackdropClick={false}
        showCloseButton={false}
        footer={
          <>
            {isSaving && <p className="field-note form-actions-secondary">{t.form.saving}</p>}
            <Button
              variant="outlined"
              disabled={isSaving}
              onClick={() => {
                setFormMode('closed');
              }}
            >
              {t.form.cancel}
            </Button>
            <Button disabled={isSaving || hasErrors(validateDraft(draft))} onClick={submit}>
              {t.form.save}
            </Button>
          </>
        }
      >
        <NoticeForm
          draft={draft}
          errors={errors}
          saveError={formMode === 'create' ? create.error : update.error}
          fieldErrors={formMode === 'create' ? create.fieldErrors : update.fieldErrors}
          workOrders={workOrders}
          onChange={(patch) => {
            setDraft((prev) => ({ ...prev, ...patch }));
          }}
        />
      </Dialog>

      <Dialog
        className={confirming === 'close' ? 'dialog-icon-cancel' : 'dialog-icon-send'}
        open={confirming !== 'none'}
        onClose={() => {
          setConfirming('none');
        }}
        title={confirming === 'close' ? t.detail.closeTitle : t.detail.publishTitle}
        closeOnBackdropClick={false}
        showCloseButton={false}
        footer={
          <>
            <Button
              variant="outlined"
              disabled={publish.isSaving || close.isSaving}
              onClick={() => {
                setConfirming('none');
              }}
            >
              {t.detail.cancel}
            </Button>
            <Button
              disabled={publish.isSaving || close.isSaving}
              onClick={() => {
                if (confirming === 'close') close.write({});
                else publish.write({});
              }}
            >
              {confirming === 'close' ? t.detail.close : t.detail.confirm}
            </Button>
          </>
        }
      >
        {selected !== null && <p className="notice-confirm-target">{selected.title}</p>}
        <p className="dialog-lead">
          {confirming === 'close' ? t.detail.closeLead : t.detail.publishLead}
        </p>
      </Dialog>
    </>
  );
};
