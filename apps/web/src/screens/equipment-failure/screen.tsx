import { Breadcrumb, Button, Dialog, PageHeader } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';

import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { SaveErrorBanner } from '../../patterns/master';
import { ScreenHeader } from '../../patterns/screen-header';
import { DetailPane } from './detail-pane';
import { FailureFilterBar } from './failure-filter-bar';
import { FailureTable } from './failure-table';
import {
  DEFAULT_FILTERS,
  readFilters,
  readPage,
  readSelected,
  toListQuery,
  toSearchParams,
  type FailureFilters,
} from './filters';
import { LoadErrorBanner } from './load-error-banner';
import { equipmentNote, useEquipmentOptions } from './lookups';
import { PageNav } from './page-nav';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import {
  useComplete,
  useFailureDetail,
  useFailureList,
  useHandlingUpdate,
  useStartHandling,
} from './queries';
import { openDowntimeWarning } from './transitions';
import type { BreakdownReportView, SelectOption } from './types';

const t = messages.equipmentFailure;

const LIST_PAGE_SIZE = 50;

const EMPTY_ROWS: BreakdownReportView[] = [];

type PendingAction = 'start' | 'complete' | null;

export const EquipmentFailureScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);

  const filters = useMemo<FailureFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const selectedId = readSelected(searchParams);
  const listQuery = useMemo(
    () => ({
      ...toListQuery(filters, page),
      ...(pageSize === LIST_PAGE_SIZE ? {} : { size: pageSize }),
    }),
    [filters, page, pageSize],
  );

  const [causeCode, setCauseCode] = useState('');
  const [handlingNote, setHandlingNote] = useState('');
  const [pending, setPending] = useState<PendingAction>(null);

  const list = useFailureList(listQuery);
  const detail = useFailureDetail(selectedId);
  const equipments = useEquipmentOptions();

  const rows = list.data?.items ?? EMPTY_ROWS;
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);
  const detailView = detail.data ?? null;

  useEffect(() => {
    setCauseCode(detailView?.handling.causeCode ?? '');
    setHandlingNote(detailView?.handling.handlingNote ?? '');
  }, [detailView?.breakdownId]);

  const apply = (
    nextFilters: FailureFilters,
    nextPage = 1,
    nextSelected: number | null = null,
  ): void => {
    setSearchParams(toSearchParams(nextFilters, nextPage, nextSelected));
  };

  const closePending = (): void => {
    setPending(null);
  };

  const update = useHandlingUpdate(selectedId, () => {
    void detail.refetch();
  });
  const startHandling = useStartHandling(selectedId, () => {
    closePending();
    void detail.refetch();
  });
  const complete = useComplete(selectedId, () => {
    closePending();
    void detail.refetch();
  });

  const equipmentOptions: SelectOption[] = equipments.entries.map((entry) => ({
    value: entry.value,
    label: entry.label,
  }));

  const isSaving = update.isSaving || startHandling.isSaving || complete.isSaving;
  const writeError = update.error ?? startHandling.error ?? complete.error;
  const fieldErrors = { ...update.fieldErrors, ...complete.fieldErrors };

  const clearOtherErrors = (keep: 'update' | 'start' | 'complete'): void => {
    if (keep !== 'update') update.reset();
    if (keep !== 'start') startHandling.reset();
    if (keep !== 'complete') complete.reset();
  };

  const confirmPending = (): void => {
    if (pending === 'start') {
      clearOtherErrors('start');
      startHandling.write(undefined);
      return;
    }

    if (pending === 'complete') {
      clearOtherErrors('complete');
      complete.write({ causeCode, handlingNote });
    }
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
        storageKey="omf-mes:equipment-failure"
        filter={{
          label: t.panes.filters,
          content: (
            <>
              <h2 className="pane-title">{t.panes.filters}</h2>
              <FailureFilterBar
                appliedFilters={filters}
                equipmentOptions={equipmentOptions}
                equipmentNote={equipmentNote(equipments)}
                onSearch={(next) => {
                  apply(next);
                }}
                onReset={() => {
                  apply(DEFAULT_FILTERS);
                }}
              />
            </>
          ),
        }}
        list={{
          label: t.panes.list,
          title: t.panes.list,
          count: list.data?.page.total,
          className: 'equipment-failure-pane equipment-failure-list-pane',
          content: !list.isError && (
            <>
              <FailureTable
                rows={rows}
                selectedId={selectedId}
                isLoading={list.isPending}
                isBeyondLast={pageView.isBeyondLast}
                onSelect={(breakdownId) => {
                  apply(filters, page, breakdownId === selectedId ? null : breakdownId);
                }}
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
          label: t.panes.detail,
          className: 'equipment-failure-pane equipment-failure-detail-pane',
          content: (
            <>
              <h2 className="pane-title">{t.panes.detail}</h2>
              {detail.isError ? (
                <LoadErrorBanner
                  error={detail.error}
                  onRetry={() => {
                    void detail.refetch();
                  }}
                />
              ) : (
                <>
                  <SaveErrorBanner error={writeError} />
                  <DetailPane
                    detail={detailView}
                    isLoading={detail.isPending && selectedId !== null}
                    causeCode={causeCode}
                    handlingNote={handlingNote}
                    fieldErrors={fieldErrors}
                    isSaving={isSaving}
                    onChangeCause={setCauseCode}
                    onChangeNote={setHandlingNote}
                    onSave={() => {
                      clearOtherErrors('update');
                      update.write({
                        causeCode: causeCode === '' ? null : causeCode,
                        handlingNote: handlingNote.trim() === '' ? null : handlingNote,
                      });
                    }}
                    onStartHandling={() => {
                      setPending('start');
                    }}
                    onComplete={() => {
                      setPending('complete');
                    }}
                  />
                </>
              )}
            </>
          ),
        }}
      />

      <Dialog
        className="dialog-icon-check"
        open={pending !== null}
        onClose={closePending}
        title={
          pending === 'complete'
            ? t.actions.completeConfirmTitle
            : t.actions.startHandlingConfirmTitle
        }
        closeOnBackdropClick={false}
        footer={
          <>
            <Button variant="outlined" onClick={closePending} disabled={isSaving}>
              {t.actions.cancel}
            </Button>
            <Button onClick={confirmPending} disabled={isSaving}>
              {t.actions.confirm}
            </Button>
          </>
        }
      >
        <p className="dialog-lead">
          {pending === 'complete' ? t.actions.completeConfirm : t.actions.startHandlingConfirm}
        </p>
        {pending === 'complete' && openDowntimeWarning(detailView) !== null && (
          <p className="dialog-lead">{openDowntimeWarning(detailView)}</p>
        )}
      </Dialog>
    </>
  );
};
