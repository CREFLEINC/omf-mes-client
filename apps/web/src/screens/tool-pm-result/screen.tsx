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
  Table,
  TextField,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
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

/** 참조가 매 렌더 새로 만들어지면 이 값을 의존성에 둔 계산이 멈추지 않는다. */
const EMPTY_ROWS: ToolResultView[] = [];

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

/**
 * W-05-03 컨테이너 — 툴 예방보전 실적을 적는다.
 *
 * ⛔ **누계 리셋·마감을 이 폼에 두지 않는다.** 서버 v0.1.2 는 `POST /maintenance/results`의
 * `resetCounter=true`·`closed=true`를 **항상 422 INVALID**로 거부한다(통보 113·114 · 대응표
 * 「보전 실적 마감·리셋」). 절대 성공할 수 없는 조작을 보여 주지 않는다 — 목록의 리셋·마감
 * 이력 칸(`resetCounter`·`shotCountBeforeReset`·`shotCountAfterReset`·`closed`)은 **기존
 * 이력을 보여주는 읽기 전용으로 남는다**(막힌 것은 새로 거는 쓰기뿐이다).
 *
 * ⭐ **툴 상세를 부르는 이유는 사람이 볼 누계를 보여 주기 위해서다.** 쓰기에도 낙관적 잠금
 * 토큰(`If-Match`)이 실리는데, 그 값도 이 상세 조회의 ETag 다.
 *
 * **고른 툴은 주소가 소유한다** — 새로고침·공유가 같은 툴을 연다.
 */
export const ToolPmResultScreen = () => {
  /* 쪽 크기 — 품질 화면과 같은 10 · 20 · 50, 주소 `size`. 기본(종전 20)은 적지 않는다(#360). */
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(PAGE_SIZE);
  const startedId = useId();
  const finishedId = `${startedId}-finished`;
  const noteId = `${startedId}-note`;
  const vendorId = `${startedId}-vendor`;

  const toolParam = searchParams.get('tool') ?? '';
  const moldId = isPositiveInteger(toolParam) ? Number(toolParam) : null;

  /* 쪽도 주소가 소유한다 — 새로고침이 보던 쪽으로 돌아온다. */
  const pageParam = searchParams.get('page') ?? '';
  const page = isPositiveInteger(pageParam) ? Number(pageParam) : 1;

  const [draft, setDraft] = useState<ToolResultDraft>({ ...EMPTY_DRAFT, tool: toolParam });
  const [errors, setErrors] = useState<DraftErrors>({});

  /**
   * 방금 저장했는가. **상태가 아니라 결과다.**
   *
   * 저장에 성공하면 폼이 비므로 **화면만 보고는 저장됐는지 취소됐는지 알 수 없다** — 「했다」를
   * 말하지 않으면 같은 사람이 한 번 더 누른다.
   */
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
    /* 상세를 다시 읽는다 — 방금 적은 실적이 목록에 반영될 시점과 맞춘다. */
    void detail.refetch();
  });

  const tool = detail.data === undefined ? null : toToolView(detail.data);
  const rows = results.data?.items ?? EMPTY_ROWS;
  const pageView = results.data === undefined ? null : toPageView(results.data.page, rows.length);

  /*
   * ⭐ **서버가 되말한 필드 오류를 화면이 전부 그린다.** `knownFields` 에 이름을 올리면 그
   * 항목은 배너에서 빠져 인라인으로만 나온다 — 그릴 자리가 없으면 그대로 사라진다.
   */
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

  /* 다시 치기 시작하면 「저장했습니다」를 지운다 — 남겨 두면 아직 안 보낸 값을 보냈다고 말한다. */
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
      key: 'period',
      header: t.table.startedAt,
      align: 'center',
      render: (row) => (
        <span className="stacked-cell">
          <span>{formatMoment(row.startedAt)}</span>
          <span>{row.finishedAt === null ? t.table.ongoing : formatMoment(row.finishedAt)}</span>
        </span>
      ),
    },
    { key: 'resultNote', header: t.table.resultNote, render: (row) => row.resultNote },
    {
      key: 'reset',
      header: t.table.reset,
      align: 'center',
      render: (row) =>
        row.resetCounter ? <Chip size="sm">{t.table.reset}</Chip> : t.table.notAvailable,
    },
    {
      key: 'shots',
      header: t.table.shotBefore,
      align: 'end',
      /* 서버가 얼린 값이다 — 화면이 만들지 않는다. 없으면 「—」다. */
      render: (row) =>
        row.shotCountBeforeReset === null
          ? t.table.notAvailable
          : formatCount(row.shotCountBeforeReset),
    },
    {
      key: 'shotAfter',
      header: t.table.shotAfter,
      align: 'end',
      render: (row) =>
        row.shotCountAfterReset === null
          ? t.table.notAvailable
          : formatCount(row.shotCountAfterReset),
    },
    {
      key: 'closed',
      header: t.table.closed,
      align: 'center',
      render: (row) =>
        row.closed ? <Chip size="sm">{t.table.closed}</Chip> : t.table.notAvailable,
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

      {/* 툴 고르기 · 이력 목록 | 실적 등록 — 다른 목록 · 상세 화면과 같은 공용 분할(가운데 막대 · [좌우 | 상하] 배치 단추 · #360). */}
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
              {/* ⭐ 잠금 토큰이 이 조회에서 온다 — 실패하면 되돌리기를 보낼 수 없다. */}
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
                <div className="wide-table tool-pm-result-table">
                  <Table
                    caption={<span className="tool-pm-result-table-caption">{t.panes.list}</span>}
                    columns={columns}
                    rows={rows}
                    getRowId={(row) => String(row.maintenanceResultId)}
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
              )}
              {/* 예방보전 이력은 여러 해 쌓인다 — 첫 쪽만 그리고 「이게 전부」로 보이게 두지 않는다. */}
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
              {/* 되돌린 저장과 그냥 저장을 가려 말한다 — 되돌리기만이 툴 마스터를 바꾼다. */}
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
                  /* 자체 수행이면 수행자, 외주면 외주처가 필수다(짝 제약). */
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

              {/* ⚠ 값 목록이 없어 부위를 적을 수 없다. 감추지 않고 사유를 낸다. */}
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
                {/* 저장하는 동안 무엇을 하고 있는지 말한다 — 늦으면 사람은 한 번 더 누른다. */}
                {create.isSaving && (
                  <p className="field-note form-actions-secondary">{t.form.saving}</p>
                )}
                <Button
                  onClick={requestSave}
                  /* 잠금 토큰이 아직 없으면 보내도 막힌다 — 누르기 전에 잠근다. */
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
