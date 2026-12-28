import {
  AlertBanner,
  Breadcrumb,
  Button,
  Chip,
  type Column,
  Dialog,
  EmptyState,
  Icon,
  PageHeader,
  TextArea,
  TextField,
  useToast,
} from '@crefle/web-ui';
import type { components, InspectionSheet } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState } from 'react';

import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';
import { DatePicker } from '../../patterns/date-picker';
import { InfoTip } from '../../patterns/info-tip';
import { ItemSelect } from '../../patterns/item-select';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { OaOnlyGate } from '../../patterns/oa-only-gate';
import { usePageHub } from '../../patterns/page-hub';
import {
  ListAddButton,
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PAGE_SIZES, PageNav, type PageSize } from '../../patterns/page-nav';
import { Select } from '../../patterns/select';
import { useSession } from '../../patterns/session';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { useOpenSheet, useSheet } from './sheet-queries';
import {
  type Decision,
  type InspectionSheetListQuery,
  PAGE_SIZE,
  useDecision,
  useScanFilter,
  useSheetList,
  useWorkOrderFilter,
} from './queries';
import { useFourMChangeTypeLabel } from '../four-m-inputs/panel';
import { useItemNames } from '../inspection-result-insights/item-names';
import { downloadSheetXlsx } from './export';
import { type DetailTab, SheetDetail } from './sheet-detail';
import { SheetEntry } from './sheet-entry';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';

type InspectionSheetSummary = components['schemas']['InspectionSheetSummary'];

const t = messages.inspectionSheet;
const hubText = messages.common.inspectionHub;

const Ellipsis = ({ text, title, muted }: { text: string; title?: string; muted?: boolean }) => (
  <span
    className={
      muted ? 'inspection-sheet-ellipsis inspection-sheet-muted' : 'inspection-sheet-ellipsis'
    }
    title={title ?? text}
  >
    {text}
  </span>
);
const SIGN_PERMISSION = 'W-03-14';

const dayStart = (day: string, plusDays = 0): string | undefined => {
  if (day === '') return undefined;
  const date = new Date(`${day}T00:00:00`);
  date.setDate(date.getDate() + plusDays);
  return date.toISOString();
};

interface Filter {
  scan: string;
  itemId: string;
  formLayoutCode: '' | 'OP' | 'PP';
  workOrderNo: string;
  status: '' | InspectionSheet['statusCode'];
  from: string;
  to: string;
  page: number;
  size: PageSize;
}

const EMPTY_FILTER: Filter = {
  scan: '',
  itemId: '',
  formLayoutCode: '',
  workOrderNo: '',
  status: '',
  from: '',
  to: '',
  page: 1,
  size: PAGE_SIZE,
};

const conditionsOf = (filter: Filter): Filter => ({ ...filter, page: 1, size: PAGE_SIZE });

type HiddenKey = 'itemId' | 'workOrderNo';

const toQuery = (
  filter: Filter,
  scan: Pick<InspectionSheetListQuery, 'lotNo' | 'serialNo' | 'workOrderId'>,
): InspectionSheetListQuery => ({
  ...scan,
  ...(filter.itemId === '' ? {} : { itemId: Number(filter.itemId) }),
  ...(filter.formLayoutCode === '' ? {} : { formLayoutCode: filter.formLayoutCode }),
  ...(filter.status === '' ? {} : { statusCode: filter.status }),
  ...(filter.from === '' ? {} : { createdFrom: dayStart(filter.from) }),
  ...(filter.to === '' ? {} : { createdTo: dayStart(filter.to, 1) }),
  page: filter.page,
  size: filter.size,
});

const useListFilter = (
  filter: Filter,
): Pick<InspectionSheetListQuery, 'lotNo' | 'serialNo' | 'workOrderId'> | null => {
  const scan = useScanFilter(filter.scan);
  const workOrder = useWorkOrderFilter(filter.workOrderNo);
  return scan === null || workOrder === null ? null : { ...scan, ...workOrder };
};

const ALL_MODELS = [{ value: '', label: t.list.statusAll }];

const decideBlockOf = (sheet: InspectionSheet): string | null => {
  const unsigned = sheet.steps.filter((step) => step.signRequired && !step.result?.signedAt);
  if (unsigned.length > 0)
    return t.actions.blockedUnsigned(unsigned.map((s) => s.nameKo).join(', '));
  const ng = sheet.steps.filter(
    (step) => step.result !== null && step.result.finalJudgmentCode !== 'OK',
  );
  if (ng.length > 0) return t.actions.blockedNg(ng.map((s) => s.nameKo).join(', '));
  return null;
};

type CancelKind = 'all' | 'approve' | 'check';

const StatusChip = ({ status }: { status: InspectionSheet['statusCode'] }) => (
  <Chip variant="status" size="sm" status={status === 'COMPLETED' ? 'success' : 'warning'}>
    {t.statuses[status] ?? status}
  </Chip>
);

const SheetProgress = ({ sheet }: { sheet: InspectionSheet }) => {
  const p = t.detail.progress;
  const recorded = sheet.steps.filter((step) => step.result !== null).length;
  const completed = sheet.statusCode === 'COMPLETED';
  const deciding = sheet.approvedBy !== null || sheet.checkedBy !== null;
  const inspected = recorded === sheet.steps.length || deciding || completed;
  const steps = [
    {
      label: p.inspection(recorded, sheet.steps.length),
      state: inspected ? 'complete' : 'current',
    },
    { label: p.approval, state: completed ? 'complete' : inspected ? 'current' : 'pending' },
    { label: p.done, state: completed ? 'complete' : 'pending' },
  ] as const;
  return (
    <div className="inspection-sheet-progress">
      <ol aria-label={p.label}>
        {steps.map((step, index) => (
          <li key={index} aria-current={step.state === 'current' ? 'step' : undefined}>
            <span className="inspection-sheet-progress-step" data-state={step.state}>
              <span className="inspection-sheet-progress-no" aria-hidden>
                {index + 1}
              </span>
              {step.label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
};

export const InspectionSheetScreen = () => (
  <OaOnlyGate title={t.title} breadcrumbRoot={t.breadcrumbRoot}>
    <InspectionSheetScreenBody />
  </OaOnlyGate>
);

const InspectionSheetScreenBody = () => {
  const toast = useToast();
  const { session } = useSession();
  const hub = usePageHub();
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:inspection-sheet:split');
  const layout = useSplitOrientation('omf-mes:inspection-sheet:split-orientation');
  const ids = {
    scan: useId(),
    model: useId(),
    layout: useId(),
    reason: useId(),
    serial: useId(),
    serialInput: useId(),
    from: useId(),
    to: useId(),
  };
  const [draft, setDraft] = useState<Filter>(EMPTY_FILTER);
  const [filter, setFilter] = useState<Filter>(EMPTY_FILTER);
  const [openId, setOpenId] = useState<number | null>(null);
  const toggleOpen = (id: number) => {
    setDetailTab('basic');
    setOpenId((current) => (current === id ? null : id));
  };
  const [detailTab, setDetailTab] = useState<DetailTab>('basic');
  const [reopening, setReopening] = useState(false);
  const [confirming, setConfirming] = useState<'approve' | 'check' | null>(null);
  const cancelKindRef = useRef<CancelKind>('all');
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const lastDecision = useRef<Decision | null>(null);
  const changeTypeLabel = useFourMChangeTypeLabel();
  const [creating, setCreating] = useState(false);
  const [serialDraft, setSerialDraft] = useState('');
  const openSheet = useOpenSheet((opened) => {
    setCreating(false);
    setDetailTab('entry');
    setOpenId(opened.inspectionSheetId);
    toast.show({ variant: 'success', description: t.create.opened });
  });
  const startCreate = () => {
    setSerialDraft('');
    openSheet.reset();
    setCreating(true);
  };

  const scan = useListFilter(filter);
  const list = useSheetList(toQuery(filter, scan ?? {}), scan !== null);
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    count: list.data?.page.total,
    detail: split.detail,
    layout: layout.control,
  };
  const more = useFilterMore();
  const filterItemId = filter.itemId === '' ? undefined : Number(filter.itemId);
  const filterItemNames = useItemNames([filterItemId]);
  const chipOf = (key: HiddenKey, label: string, value: string): HiddenFilterChip<HiddenKey> => ({
    key,
    label: `${label}: ${value}`,
    removeLabel: messages.common.filterMore.remove(label),
  });
  const hiddenChips: HiddenFilterChip<HiddenKey>[] = [
    ...(filterItemId === undefined
      ? []
      : [
          chipOf(
            'itemId',
            t.columns.model,
            filterItemNames.get(filterItemId)?.label ?? messages.common.reference.loading,
          ),
        ]),
    ...(filter.workOrderNo === ''
      ? []
      : [chipOf('workOrderNo', t.columns.workOrder, filter.workOrderNo)]),
  ];
  const removeChip = (key: HiddenKey): void => {
    setDraft((prev) => ({ ...prev, [key]: '' }));
    setFilter((prev) => ({ ...prev, [key]: '', page: 1 }));
  };
  const isChanged = hasChangedFilters(
    conditionsOf(EMPTY_FILTER),
    conditionsOf(draft),
    conditionsOf(filter),
  );
  const periodReversed = draft.from !== '' && draft.to !== '' && draft.from > draft.to;
  const applyNow = (patch: Partial<Filter>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    if (next.from !== '' && next.to !== '' && next.from > next.to) return;
    setFilter((prev) => ({ ...next, page: 1, size: prev.size }));
  };
  const sheet = useSheet(openId);
  const canSign = session?.permissions?.includes(SIGN_PERMISSION) ?? false;
  const decision = useDecision(openId, (next) => {
    const done = lastDecision.current;
    setReopening(false);
    const message =
      done?.kind === 'sign'
        ? t.actions.signed(
            next.steps.find((s) => s.stepCode === done.stepCode)?.nameKo ?? done.stepCode,
          )
        : done?.kind === 'reopen'
          ? t.actions.reopened(t.actions.reopen[cancelKindRef.current])
          : next.statusCode === 'COMPLETED'
            ? t.actions.completed
            : done?.kind === 'approve'
              ? t.actions.approved
              : t.actions.checked;
    toast.show({ variant: 'success', description: message });
  });
  const decide = (next: Decision) => {
    lastDecision.current = next;
    decision.write(next);
  };

  const rows = list.data?.items ?? [];
  const data = sheet.data ?? null;
  const completed = data?.statusCode === 'COMPLETED';
  const cancelKind: CancelKind =
    data?.approvedBy != null && data.checkedBy != null
      ? 'all'
      : data?.approvedBy != null
        ? 'approve'
        : 'check';
  const decideBlock = data === null ? null : decideBlockOf(data);
  const openCancel = () => {
    cancelKindRef.current = cancelKind;
    setReason('');
    setReasonError('');
    decision.reset();
    setReopening(true);
  };

  const columns: Column<InspectionSheetSummary>[] = [
    {
      key: 'serial',
      header: t.columns.serialNo,
      width: '170px',
      align: 'center',
      render: (row) => <Ellipsis text={row.serialNo} />,
    },
    {
      key: 'model',
      header: t.columns.modelCode,
      width: '120px',
      render: (row) => <Ellipsis text={row.itemCode} />,
    },
    {
      key: 'modelName',
      header: t.columns.modelName,
      width: '160px',
      render: (row) => <Ellipsis text={row.itemName} />,
    },
    itemSpecColumn((row) => ({ itemCode: row.itemCode })),
    {
      key: 'lot',
      header: t.columns.lotNo,
      width: '260px',
      align: 'center',
      render: (row) => <Ellipsis text={row.lotNo} />,
    },
    {
      key: 'workOrder',
      header: t.columns.workOrder,
      width: '160px',
      align: 'center',
      render: (row) => <Ellipsis text={row.workOrderNo ?? '—'} />,
    },
    {
      key: 'progress',
      header: t.columns.progress,
      width: '100px',
      align: 'center',
      render: (row) => `${row.recordedStepCount}/${row.stepCount}`,
    },
    {
      key: 'ng',
      header: t.columns.ng,
      width: '100px',
      align: 'center',
      render: (row) => row.ngStepCount,
    },
    {
      key: 'status',
      header: t.columns.status,
      width: '80px',
      align: 'center',
      render: (row) => (
        <span
          title={`${t.columns.approval}: ${[row.approvedByName, row.checkedByName].map((name) => name ?? '—').join(', ')}`}
        >
          <StatusChip status={row.statusCode} />
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: t.columns.createdAt,
      align: 'center',
      width: '120px',
      render: (row) => {
        const full = formatPlantDateTime(row.createdAt) ?? '';
        return <Ellipsis text={full.slice(5)} title={full} />;
      },
    },
  ];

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

      <section ref={aboveRef} className="pane inspection-sheet-search" aria-label={t.list.search}>
        <form
          className="filter-bar inspection-results-filter"
          onSubmit={(event) => {
            event.preventDefault();
            if (periodReversed) return;
            setFilter({ ...draft, page: 1 });
          }}
        >
          <div className="inspection-results-filter-row">
            <div className="field-cell">
              <label className="field-label" htmlFor={ids.from}>
                {t.list.from}
              </label>
              <DatePicker
                id={ids.from}
                clearable
                placeholder={messages.common.selectDate}
                value={draft.from === '' ? null : draft.from}
                onChange={(value) => setDraft({ ...draft, from: value ?? '' })}
              />
            </div>
            <div className="field-cell">
              <label className="field-label" htmlFor={ids.to}>
                {t.list.to}
              </label>
              <DatePicker
                id={ids.to}
                clearable
                placeholder={messages.common.selectDate}
                value={draft.to === '' ? null : draft.to}
                onChange={(value) => setDraft({ ...draft, to: value ?? '' })}
              />
            </div>
            <div className="field-cell inspection-sheet-layout">
              <label className="field-label" htmlFor={ids.layout}>
                {t.list.layout}
              </label>
              <Select
                id={ids.layout}
                value={draft.formLayoutCode}
                options={[
                  { value: '', label: t.list.statusAll },
                  ...(['OP', 'PP'] as const).map((code) => ({
                    value: code,
                    label: messages.inspectionSheetTemplate.layouts[code] ?? code,
                  })),
                ]}
                onChange={(value) =>
                  applyNow({ formLayoutCode: value as Filter['formLayoutCode'] })
                }
              />
            </div>
            <TextField
              leadingIcon={<Icon name="search" size={18} />}
              id={ids.scan}
              containerClassName="inspection-sheet-scan"
              label={t.list.scan}
              placeholder={t.list.scanPlaceholder}
              value={draft.scan}
              onChange={(e) => setDraft({ ...draft, scan: e.target.value })}
            />
            <div className="form-actions inspection-results-filter-actions">
              {/* ui-check-ignore: C-4 막히는 까닭은 조회 줄 아래 안내 */}
              <Button type="submit" disabled={periodReversed}>
                {t.list.search}
              </Button>
              {isChanged && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setDraft(EMPTY_FILTER);
                    setFilter((prev) => ({ ...EMPTY_FILTER, size: prev.size }));
                  }}
                >
                  {t.list.reset}
                </Button>
              )}
              <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
            </div>
          </div>
          <div id={more.id} className="inspection-results-filter-detail" hidden={!more.isOpen}>
            <div className="field-cell inspection-sheet-model">
              <label className="field-label" htmlFor={ids.model}>
                {t.list.model}
              </label>
              <ItemSelect
                id={ids.model}
                includeInactive
                leadingOptions={ALL_MODELS}
                placeholder={t.list.modelPlaceholder}
                value={draft.itemId === '' ? null : draft.itemId}
                onChange={(itemId) => applyNow({ itemId: itemId ?? '' })}
              />
            </div>
            <TextField
              leadingIcon={<Icon name="search" size={18} />}
              containerClassName="inspection-sheet-work-order"
              label={t.list.workOrder}
              placeholder={t.list.workOrderPlaceholder}
              value={draft.workOrderNo}
              onChange={(e) => setDraft({ ...draft, workOrderNo: e.target.value })}
            />
          </div>
          <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={removeChip} />
          {periodReversed && (
            <p className="iqc-inspection-action-note" data-tone="info" role="status">
              <Icon name="info" size={14} aria-hidden />
              {t.list.periodReversed}
            </p>
          )}
        </form>
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split inspection-sheet-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section className="pane inspection-sheet-list-pane" aria-label={t.list.heading}>
          <PaneListHead
            title={t.list.heading}
            collapse={listCollapse}
            action={<ListAddButton label={t.create.addTarget} onClick={startCreate} />}
          />
          {list.isError && (
            <AlertBanner variant="error">
              {t.list.loadFailed}{' '}
              <Button size="sm" variant="text" onClick={() => void list.refetch()}>
                {t.list.retry}
              </Button>
            </AlertBanner>
          )}
          <ListTable
            label={t.list.caption}
            storageKey="omf-mes:inspection-sheet:columns:list"
            className="inspection-sheet-list"
            columns={columns}
            rows={rows}
            getRowId={(row) => String(row.inspectionSheetId)}
            pick={{
              currentId: openId === null ? null : String(openId),
              onPick: (row) => toggleOpen(row.inspectionSheetId),
              label: (row) => t.list.openRow(row.serialNo),
              columnKey: 'serial',
            }}
            scrollX={layout.orientation === 'row'}
            fitContent={layout.orientation === 'row'}
            busy={list.isFetching}
            empty={
              <EmptyState
                size="sm"
                live
                icon={list.isPending ? undefined : <PaneEmptyIcon name="assignment" />}
                title={list.isPending ? t.list.loading : t.list.empty}
              />
            }
          />
          {list.data !== undefined && (
            <PageNav
              meta={{
                page: list.data.page.page,
                size: PAGE_SIZES.find((size) => size === list.data.page.size) ?? filter.size,
                total: list.data.page.total,
              }}
              onChangePage={(page) => setFilter((prev) => ({ ...prev, page }))}
              onChangeSize={(size) => setFilter((prev) => ({ ...prev, size, page: 1 }))}
              controlSize="sm"
              buttonSize="md"
            />
          )}
        </section>

        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={listCollapse}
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

        <section
          className="pane inspection-sheet-detail-pane"
          aria-label={
            openId === null
              ? t.list.pickTitle
              : data === null
                ? t.detail.loading
                : t.detail.heading(data.serialNo)
          }
        >
          {openId === null && (
            <EmptyState
              size="sm"
              icon={<PaneEmptyIcon name="layers" />}
              title={t.list.pickTitle}
              description={t.list.pickHint}
            />
          )}
          {sheet.isError && <AlertBanner variant="error">{t.detail.loadFailed}</AlertBanner>}
          {openId !== null && sheet.isPending && <p className="field-note">{t.detail.loading}</p>}
          {data !== null && (
            <>
              <div className="inspection-sheet-detail-head">
                <div>
                  <h2 className="pane-title inspection-sheet-detail-title">
                    {t.detail.title}
                    <StatusChip status={data.statusCode} />
                  </h2>
                </div>
                <SheetProgress sheet={data} />
              </div>
              <SaveErrorBanner
                error={decision.error}
                onReload={() => {
                  decision.reset();
                  void sheet.refetch();
                }}
              />
              <SheetDetail
                key={data.inspectionSheetId}
                sheet={data}
                changeTypeLabel={changeTypeLabel}
                canSign={canSign && !completed}
                hasSignPermission={canSign}
                busy={decision.isSaving}
                onSign={(step) => decide({ kind: 'sign', stepCode: step.stepCode })}
                onTabChange={setDetailTab}
                initialTab={detailTab}
                entry={
                  completed ? undefined : (
                    <SheetEntry
                      sheet={data}
                      version={sheet.dataUpdatedAt}
                      onReload={() => void sheet.refetch()}
                    />
                  )
                }
              />
              {(detailTab === 'basic' || (detailTab === 'entry' && completed)) && (
                <div className="form-actions inspection-sheet-detail-actions">
                  <div className="inspection-sheet-detail-actions-start">
                    <Button
                      variant="outlined"
                      leadingIcon={<Icon name="download" size={18} aria-hidden />}
                      onClick={() => {
                        downloadSheetXlsx(data).catch(() =>
                          toast.show({ variant: 'error', description: t.excel.failed }),
                        );
                      }}
                    >
                      {t.excel.button}
                    </Button>
                  </div>
                  <div className="inspection-sheet-detail-actions-end">
                    {canSign && !completed && decideBlock !== null && (
                      <p className="iqc-inspection-action-note" data-tone="info" role="status">
                        <Icon name="info" size={14} aria-hidden />
                        {decideBlock}
                      </p>
                    )}
                    {canSign &&
                      (data.approvedBy === null ? (
                        !completed && (
                          <Button
                            variant="outlined"
                            // ui-check-ignore: C-4 막히는 까닭은 바로 왼쪽 안내 줄 · 보내는 동안에도 잠긴다
                            disabled={decision.isSaving || decideBlock !== null}
                            onClick={() => setConfirming('approve')}
                          >
                            {t.actions.approve}
                          </Button>
                        )
                      ) : (
                        <Button
                          variant="outlined"
                          disabled={decision.isSaving}
                          onClick={openCancel}
                        >
                          {t.actions.reopen[cancelKind]}
                        </Button>
                      ))}
                    {canSign &&
                      (data.checkedBy === null
                        ? !completed && (
                            <Button
                              // ui-check-ignore: C-4 막히는 까닭은 바로 왼쪽 안내 줄 · 보내는 동안에도 잠긴다
                              disabled={decision.isSaving || decideBlock !== null}
                              onClick={() => setConfirming('check')}
                            >
                              {t.actions.check}
                            </Button>
                          )
                        : data.approvedBy === null && (
                            <Button disabled={decision.isSaving} onClick={openCancel}>
                              {t.actions.reopen.check}
                            </Button>
                          ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {confirming !== null && data !== null && (
        <Dialog
          className="dialog-icon-check"
          open
          showCloseButton={false}
          onClose={() => setConfirming(null)}
          title={t.confirmDialog.title[confirming]}
          footer={
            <>
              <Button variant="outlined" onClick={() => setConfirming(null)}>
                {t.reopenDialog.close}
              </Button>
              <Button
                disabled={decision.isSaving}
                onClick={() => {
                  decide({ kind: confirming });
                  setConfirming(null);
                }}
              >
                {t.confirmDialog.ok[confirming]}
              </Button>
            </>
          }
        >
          <p className="inspection-sheet-confirm-body">{t.confirmDialog.body[confirming]}</p>
          <p className="field-note">{t.confirmDialog.note[confirming]}</p>
          {(confirming === 'approve' ? data.checkedBy : data.approvedBy) !== null && (
            <p className="iqc-inspection-action-note" data-tone="info">
              <Icon name="info" size={14} aria-hidden />
              {t.confirmDialog.completes}
            </p>
          )}
        </Dialog>
      )}

      {creating && (
        <Dialog
          className="dialog-icon-add"
          open
          size="sm"
          showCloseButton={false}
          onClose={() => setCreating(false)}
          title={t.create.title}
          footer={
            <>
              <Button variant="outlined" onClick={() => setCreating(false)}>
                {t.create.close}
              </Button>
              <Button
                type="submit"
                form={ids.serial}
                // ui-check-ignore: C-4 시리얼이 비었거나 여는 중일 때만 잠긴다
                disabled={serialDraft.trim() === '' || openSheet.isSaving}
                loading={openSheet.isSaving}
              >
                {t.create.open}
              </Button>
            </>
          }
        >
          <form
            id={ids.serial}
            onSubmit={(event) => {
              event.preventDefault();
              const serialNo = serialDraft.trim();
              if (serialNo === '' || openSheet.isSaving) return;
              openSheet.write({ serialNo });
            }}
          >
            <span className="info-label">
              <label className="field-label" htmlFor={ids.serialInput}>
                {t.create.serial}
              </label>
              <span className="required-mark" aria-hidden="true">
                *
              </span>
              <InfoTip text={t.create.note} />
            </span>
            <TextField
              id={ids.serialInput}
              placeholder={t.create.placeholder}
              value={serialDraft}
              required
              fullWidth
              autoFocus
              error={openSheet.fieldErrors.serialNo}
              onChange={(event) => setSerialDraft(event.target.value)}
            />
            <SaveErrorBanner error={openSheet.error} />
          </form>
        </Dialog>
      )}

      {reopening && data !== null && (
        <Dialog
          className="dialog-icon-undo"
          open
          showCloseButton={false}
          onClose={() => setReopening(false)}
          title={t.actions.reopen[cancelKind]}
          footer={
            <>
              <Button variant="outlined" onClick={() => setReopening(false)}>
                {t.reopenDialog.close}
              </Button>
              <Button
                disabled={decision.isSaving}
                loading={decision.isSaving}
                onClick={() => {
                  if (reason.trim() === '') {
                    setReasonError(t.reopenDialog.required);
                    return;
                  }
                  decide({ kind: 'reopen', reason: reason.trim() });
                }}
              >
                {t.actions.reopen[cancelKind]}
              </Button>
            </>
          }
        >
          <p>{t.reopenDialog.body[cancelKind]}</p>
          <span className="field-label">
            <label htmlFor={ids.reason}>{t.reopenDialog.reason}</label>
            <span aria-hidden="true" className="required-mark">
              {' *'}
            </span>
          </span>
          <TextArea
            id={ids.reason}
            aria-label={t.reopenDialog.reason}
            placeholder={t.reopenDialog.placeholder}
            value={reason}
            maxLength={500}
            rows={3}
            required
            fullWidth
            error={reasonError || decision.fieldErrors.reason || undefined}
            onChange={(event) => setReason(event.target.value)}
          />
        </Dialog>
      )}
    </>
  );
};
