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
  Table,
  TextField,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useMemo, useState } from 'react';

import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';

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
  dueAxisLabel,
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

/** 목록 쪽 크기 기본 — 계약 `size` 기본 50(종전에는 싣지 않아 이 값이었다 · #360). */
const LIST_PAGE_SIZE = 50;

/** 「조건 더보기」에 접힌 체크칸. */
type HiddenFlag = 'dueOnly' | 'withoutOpenOrder' | 'guaranteedMissing';

/** 참조가 매 렌더 새로 만들어지면 이 값을 의존성에 둔 계산이 멈추지 않는다. */
const EMPTY_ROWS: MoldView[] = [];

/** 값이 없는 칸. ⛔ 0으로 채우지 않는다 — 「0이었다」와 「낼 수 없다」는 다른 사실이다. */
const notComputable = (value: number | null, format: (value: number) => string): string =>
  value === null ? t.table.notComputable : format(value);

/**
 * W-05-02 컨테이너 — 예방보전이 도래한 툴을 보고 오더를 낸다.
 *
 * ⭐ **도래 판정을 서버가 한다.** 화면은 날짜도 초과율도 계산하지 않고 서버가 준 값과 「왜
 * 도래했는가」를 그대로 옮긴다 — 계산하면 서버 값과 갈리고, 갈린 순간 어느 쪽이 맞는지
 * 화면에서 확인할 수단이 없다.
 *
 * ⭐ **한 오더 = 한 툴이다.** 여럿을 고르면 오더가 여럿 만들어지고 **일부만 성공할 수 있다** —
 * 계약이 경로를 하나로 둔 이유가 그것이다. 그래서 결과를 툴마다 말하고, 실패한 툴은 고른 채로
 * 남긴다.
 *
 * ⛔ **값이 없으면 0으로 채우지 않는다.** 적정타수가 없으면 초과율·사용 가능이 「산출 불가」이고,
 * 기준일·주기가 없으면 다음 예정일이 「기준 없음」이다.
 *
 * **보이는 조건은 둘이다**(C-6) — 공장 · 정렬. 체크칸 셋은 「조건 더보기」에 접고, 걸려 있으면 칩으로
 * 알린다. 「도래한 것만」 · 「열린 오더 없는 것만」은 기본이 켜짐이라 처음부터 칩이 보인다 — 무엇으로
 * 좁혀 보고 있는지가 접혀서도 드러난다. 「초기화」는 처음 값과 다를 때만 보인다.
 */
export const ToolPmOrderScreen = () => {
  /* 쪽 크기 — 품질 화면과 같은 10 · 20 · 50, 주소 `size`. 기본(계약 기본 50)은 싣지도 적지도 않는다(#360). */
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

  /* 결과가 있으면 성공한 툴을 선택에서 빼고 실패한 것만 남긴다. */
  const failedIds = create.outcomes
    .filter((outcome) => outcome.kind === 'error')
    .map((outcome) => outcome.moldId);
  const succeededCount = create.outcomes.filter((outcome) => outcome.kind === 'ok').length;

  const effectiveSelection = create.outcomes.length === 0 ? selected : failedIds;

  const toOptions = (entries: { value: string; label: string }[]): SelectOption[] =>
    entries.map((entry) => ({ value: entry.value, label: entry.label }));

  /* 접힌 칸(체크칸 셋)에 걸린 조건만 칩으로 — 보이는 칸(공장 · 정렬)의 값은 칸이 말한다. */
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

  const columns: Column<MoldView>[] = [
    {
      key: 'pick',
      header: '',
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
    },
    {
      key: 'mold',
      header: t.table.mold,
      render: (row) => (
        <span className="stacked-cell">
          <span>{row.moldCode}</span>
          <span>{row.moldName}</span>
        </span>
      ),
    },
    {
      key: 'shotUsage',
      header: t.table.shotUsage,
      align: 'end',
      /*
       * ⭐ 초과율은 100을 넘을 수 있다. 막대는 100에서 멈추고 **넘었다는 사실은 글자와 색이**
       * 말한다 — 막대만 길게 두면 다른 줄과 견줄 수 없고, 색만 두면 색을 못 보는 사람에게
       * 아무것도 전해지지 않는다.
       */
      render: (row) => (
        <span className="stacked-cell">
          <span className={isOverLimit(row.shotUsageRatio) ? 'figure-alert' : undefined}>
            {row.shotUsageRatio === null
              ? t.table.notComputable
              : `${formatRatio(row.shotUsageRatio)}%${isOverLimit(row.shotUsageRatio) ? ` ${t.table.overLimit}` : ''}`}
          </span>
          {row.shotUsageRatio !== null && (
            <Progress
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
      align: 'end',
      render: (row) => formatCount(row.currentShotCount),
    },
    {
      /*
       * ⛔ 누계와 적정타수를 한 칸에 쌓지 않는다 — 머리글이 하나뿐이라 **아래 수가 무엇인지
       * 이름이 없다.** 브라우저 확인에서 두 수가 이름 없이 겹쳐 보였다.
       */
      key: 'guaranteed',
      header: t.table.guaranteed,
      align: 'end',
      render: (row) => notComputable(row.guaranteedShotCount, formatCount),
    },
    {
      key: 'available',
      header: t.table.available,
      align: 'end',
      render: (row) => notComputable(row.availableShotCount, formatCount),
    },
    {
      key: 'nextPm',
      header: t.table.nextPm,
      align: 'center',
      /* ⛔ 기준일이나 주기가 없으면 「기준 없음」이다 — 빈 칸으로 두면 자료가 빠진 것으로 읽힌다. */
      render: (row) => row.nextPmDate ?? t.table.noBaseline,
    },
    {
      key: 'dueAxis',
      header: t.table.dueAxis,
      align: 'center',
      render: (row) => <Chip size="sm">{dueAxisLabel(row)}</Chip>,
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

      {/* 조회 조건 · 목록 | 오더 폼 공용 분할 — 가운데 막대로 폭, [좌우 | 상하]로 배치, 상하일 때 높이 막대(#360). */}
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

              {/* `hidden` 은 감싸는 상자에 둔다 — `.filter-bar` 의 display 가 속성을 덮는다. */}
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

              {/* 조건은 바꾸는 즉시 나가므로 칩의 × 도 그 조건만 풀어 곧바로 다시 조회한다. */}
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
              <div className="wide-table tool-pm-order-table">
                <Table
                  caption={<span className="tool-pm-order-table-caption">{t.panes.list}</span>}
                  columns={columns}
                  rows={rows}
                  getRowId={(row) => String(row.moldId)}
                  density="compact"
                  empty={
                    <EmptyState
                      size="sm"
                      live
                      title={t.table.emptyTitle}
                      description={t.table.empty}
                    />
                  }
                />
              </div>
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
              {/* ⭐ 한 오더 = 한 툴 — 몇 건이 만들어지는지 미리 말한다. */}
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
                {/* 항목이 하나도 없으면 발행이 막힌다 — 필수 표시. */}
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              </h3>
              {/* ⭐ 툴은 항목 마스터가 없어 이름을 직접 적는다. */}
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
