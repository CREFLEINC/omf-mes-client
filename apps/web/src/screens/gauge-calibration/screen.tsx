import { Breadcrumb, PageHeader } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { SaveErrorBanner } from '../../patterns/master';
import { ScreenHeader } from '../../patterns/screen-header';
import { CalibrationFilterBar } from './calibration-filter-bar';
import {
  EMPTY_FILTERS,
  readFilters,
  readPage,
  toListQuery,
  toSearchParams,
  type CalibrationFilters,
} from './filters';
import {
  EMPTY_DRAFT,
  hasErrors,
  toCreateBody,
  validateDraft,
  type CalibrationDraft,
  type DraftErrors,
} from './form-draft';
import { HistoryForm } from './history-form';
import { HistoryTable } from './history-table';
import { LoadErrorBanner } from './load-error-banner';
import { equipmentNote, useEquipmentOptions } from './lookups';
import { PageNav } from './page-nav';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import { useCalibrationCreate, useCalibrationList } from './queries';
import { SaveConfirmDialog } from './save-confirm-dialog';
import { byRecentFirst, type CalibrationView, type SelectOption } from './types';

const t = messages.gaugeCalibration;

const LIST_PAGE_SIZE = 50;

const EMPTY_ROWS: CalibrationView[] = [];

export const GaugeCalibrationScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);

  const filters = useMemo<CalibrationFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const listQuery = useMemo(
    () => ({
      ...toListQuery(filters, page),
      ...(pageSize === LIST_PAGE_SIZE ? {} : { size: pageSize }),
    }),
    [filters, page, pageSize],
  );

  const [draft, setDraft] = useState<CalibrationDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [isConfirming, setConfirming] = useState(false);

  const list = useCalibrationList(listQuery);
  const equipments = useEquipmentOptions();

  const rows = useMemo(() => byRecentFirst(list.data?.items ?? EMPTY_ROWS), [list.data?.items]);
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const create = useCalibrationCreate(() => {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setConfirming(false);
  });

  const equipmentOptions: SelectOption[] = equipments.entries.map((entry) => ({
    value: entry.value,
    label: entry.label,
  }));

  const apply = (nextFilters: CalibrationFilters, nextPage = 1): void => {
    setSearchParams(toSearchParams(nextFilters, nextPage));
  };

  const requestSave = (): void => {
    const nextErrors = validateDraft(draft);

    setErrors(nextErrors);

    if (hasErrors(nextErrors)) return;

    setConfirming(true);
  };

  const confirmSave = (): void => {
    create.write(toCreateBody(draft));
  };

  const mergedErrors: DraftErrors = {
    ...errors,
    ...(create.fieldErrors.equipmentId === undefined
      ? {}
      : { equipment: create.fieldErrors.equipmentId }),
    ...(create.fieldErrors.historyTypeCode === undefined
      ? {}
      : { historyTypeCode: create.fieldErrors.historyTypeCode }),
    ...(create.fieldErrors.performedOn === undefined
      ? {}
      : { performedOn: create.fieldErrors.performedOn }),
    ...(create.fieldErrors.resultCode === undefined
      ? {}
      : { resultCode: create.fieldErrors.resultCode }),
    ...(create.fieldErrors.nextDueOn === undefined
      ? {}
      : { nextDueOn: create.fieldErrors.nextDueOn }),
  };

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
        storageKey="omf-mes:gauge-calibration"
        filter={{
          label: t.panes.filters,
          content: (
            <>
              <h2 className="pane-title">{t.panes.filters}</h2>
              <CalibrationFilterBar
                appliedFilters={filters}
                equipmentOptions={equipmentOptions}
                equipmentNote={equipmentNote(equipments)}
                onSearch={(next) => {
                  apply(next);
                }}
                onReset={() => {
                  apply(EMPTY_FILTERS);
                }}
              />
            </>
          ),
        }}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: list.data?.page.total,
          className: 'gauge-calibration-pane',
          content: !list.isError && (
            <>
              <HistoryTable
                rows={rows}
                isLoading={list.isPending}
                isBeyondLast={pageView.isBeyondLast}
                onFirstPage={() => {
                  apply(filters);
                }}
              />
              {!list.isPending && !pageView.isBeyondLast && (
                <PageNav
                  view={pageView}
                  onChange={(nextPage) => {
                    apply(filters, nextPage);
                  }}
                  sizes={PAGE_SIZES}
                  onChangeSize={changePageSize}
                />
              )}
            </>
          ),
        }}
        detail={{
          label: t.panes.form,
          className: 'gauge-calibration-pane',
          content: (
            <>
              <h2 className="pane-title">{t.panes.form}</h2>
              <SaveErrorBanner error={create.error} />
              <HistoryForm
                draft={draft}
                errors={mergedErrors}
                equipmentOptions={equipmentOptions}
                equipmentNote={equipmentNote(equipments)}
                isSaving={create.isSaving}
                onChange={(next) => {
                  setDraft(next);
                }}
                onSubmit={requestSave}
                onReset={() => {
                  setDraft(EMPTY_DRAFT);
                  setErrors({});
                  create.reset();
                }}
              />
            </>
          ),
        }}
      />

      <SaveConfirmDialog
        open={isConfirming}
        draft={draft}
        equipmentOptions={equipmentOptions}
        isSaving={create.isSaving}
        onConfirm={confirmSave}
        onCancel={() => {
          setConfirming(false);
        }}
      />
    </>
  );
};
