import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  Icon,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { type MasterDataPlant, plantSelectOf } from '../../patterns/master-data-plant';
import {
  FilterMoreButton,
  HiddenFilterChips,
  type HiddenFilterChip,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import type { LookupSource } from '../../patterns/lookup-display';
import { PageNav, type PageNavMeta, type PageSize } from '../../patterns/page-nav';
import { UsageName } from '../../patterns/usage-chip';
import {
  SORT_OPTIONS,
  type CodeOption,
  codeLabel,
  defaultToolFilters,
  selectableOptions,
  toToolSort,
} from './code-options';
import { PmBadge } from './pm-badge';
import { judgePm } from './pm-status';
import { SelectField } from './select-field';
import { availableShots, isOverUsed, type ShotFigure, shotUsage } from './shot-counts';
import { countText, figureText, ratioText } from './shot-text';
import type { Mold, ToolFilters } from './types';

export interface ToolListPaneProps {
  items: Mold[];
  isLoading: boolean;
  appliedFilters: ToolFilters;
  onApplyFilters: (next: ToolFilters) => void;
  plantOptions: CodeOption[];
  /** 위 줄 사업부가 정한 공장 — 하나면 공장 칸을 감춘다. */
  plant?: MasterDataPlant;
  /** 도구 유형 — 서버 공통코드가 정본이다(omf-all-around#52). */
  typeSource: LookupSource;
  /** 유형 선택지의 한계 안내(값 없음·조회 실패). 없으면 붙이지 않는다 */
  typeNote?: string;
  statusOptions: CodeOption[];
  /** 고른 줄(파랑). 고른 줄이 없으면 `null`. */
  selectedId: number | null;
  /** 줄을 누르거나 Enter · Space. */
  onPick: (tool: Mold) => void;
  /** 고른 줄을 한 번 더 누르면 고르기를 푼다(모든 목록 같은 동작). */
  onUnpick: () => void;
  /** 서버가 센 쪽 정보 — 조회 전 · 실패면 `null`(쪽 이동을 세우지 않는다). */
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: PageSize) => void;
  onImport: () => void;
  loadError: ReactNode;
}

const t = messages.toolMaster;

/**
 * 「조회」를 눌러야 나가는 조건. **체크칸과 정렬은 여기 없다** — 바꾸는 즉시 나간다.
 *
 * ⛔ **한 벌을 나눠 갖지 않는다.** 초안이 즉시 적용되는 조건까지 품으면, 체크칸을 켠 뒤
 * 「조회」를 누를 때 초안에 남아 있던 옛 값이 방금 켠 것을 조용히 되돌린다(client#314 에서
 * 실제로 났던 결함이다).
 */
interface DraftFilters {
  q: string;
  plantId: string;
  toolTypeCode: string;
}

const draftOf = (filters: ToolFilters): DraftFilters => ({
  q: filters.q,
  plantId: filters.plantId,
  toolTypeCode: filters.toolTypeCode,
});

/**
 * 조건이 하나라도 걸려 있는가. **정렬은 조건이 아니다** — 목록을 좁히지 않으므로
 * 「조건에 맞는 것이 없다」의 근거가 될 수 없다.
 */
const hasAnyFilter = (filters: ToolFilters): boolean =>
  filters.q !== '' ||
  filters.plantId !== '' ||
  filters.toolTypeCode !== '' ||
  filters.guaranteedShotCountMissing ||
  filters.pmDueOnly ||
  filters.includeInactive;

/** 「조건 더보기」에 접힌 체크칸 — 걸려 있으면 칩으로 알린다. 정렬은 목록을 좁히지 않아 칩을 두지 않는다. */
type HiddenFlag = 'guaranteedShotCountMissing' | 'pmDueOnly' | 'includeInactive';

/**
 * 조회 줄과 목록을 따로 돌려준다 — 통일 배치(#350)에서 조회 줄 · 조건 더보기 · 관리 액션은 조회 조건 상자에,
 * 표는 목록 상자에 선다. 초안 조건은 여기 한 곳이 갖는다.
 */
export const useToolListPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  plantOptions,
  plant,
  typeSource,
  typeNote,
  statusOptions,
  selectedId,
  onPick,
  onUnpick,
  pageMeta,
  onChangePage,
  onChangePageSize,
  onImport,
  loadError,
}: ToolListPaneProps): { filter: ReactNode; list: ReactNode } => {
  /* 「추가 필터」 이름표가 체크칸 무리의 이름이 된다 — 상자 없이 묶는 자리라 이름으로 잇는다. */
  const extraLabelId = useId();
  const more = useFilterMore();
  // 트리거 모델: 편집은 모아서 적용, 해제는 즉시.
  const [draft, setDraft] = useState<DraftFilters>(draftOf(appliedFilters));
  const { q: appliedQ, plantId: appliedPlantId, toolTypeCode: appliedType } = appliedFilters;

  /* 밖에서 조건이 되돌려지면(초기화·칩 제거) 초안도 그것을 따라간다. */
  useEffect(() => {
    setDraft({ q: appliedQ, plantId: appliedPlantId, toolTypeCode: appliedType });
  }, [appliedQ, appliedPlantId, appliedType]);

  /** 초안을 지금 적용된 조건 «위에» 얹는다 — 즉시 적용된 체크칸·정렬을 건드리지 않는다. */
  const applyDraft = (overrides: Partial<DraftFilters> = {}): void => {
    onApplyFilters({ ...appliedFilters, ...draft, ...overrides });
  };

  /*
   * ⛔ **초안을 손으로 거둔다 — 위 효과에 맡기지 않는다.**
   * 효과는 «적용된 값이 달라졌을 때»만 돈다. 적용된 검색어가 이미 비어 있는데 칸에만
   * 낱말이 남아 있으면 달라지는 값이 없어 효과가 돌지 않고, 칸이 그대로 남는다.
   * 그 상태로 「조회」를 누르면 초기화한 줄 알았던 조건이 되살아난다.
   */
  const resetAll = (): void => {
    setDraft(draftOf(defaultToolFilters));
    onApplyFilters(defaultToolFilters);
  };

  /*
   * 접힌 칸(체크칸 셋)에 걸린 조건만 칩으로 — 보이는 칸(검색 · 공장 · 유형)의 값은 칸이 말한다.
   * 체크칸은 즉시 적용이라 × 도 곧바로 나간다.
   */
  const hiddenChips: HiddenFilterChip<HiddenFlag>[] = [
    ...(appliedFilters.guaranteedShotCountMissing
      ? [
          {
            key: 'guaranteedShotCountMissing' as const,
            label: t.filters.guaranteedMissingOnly,
            removeLabel: t.filters.chipRemoveGuaranteedMissing,
          },
        ]
      : []),
    ...(appliedFilters.pmDueOnly
      ? [
          {
            key: 'pmDueOnly' as const,
            label: t.filters.pmDueOnly,
            removeLabel: t.filters.chipRemovePmDue,
          },
        ]
      : []),
    ...(appliedFilters.includeInactive
      ? [
          {
            key: 'includeInactive' as const,
            label: messages.common.includeInactive,
            removeLabel: t.filters.chipRemoveIncludeInactive,
          },
        ]
      : []),
  ];

  /* 「초기화」는 편집 중이거나 적용된 조건이 처음 값과 다를 때만 — 정렬도 처음 값으로 되돌리므로 함께 본다. */
  const isChanged = hasChangedFilters(
    defaultToolFilters,
    { ...appliedFilters, ...draft },
    appliedFilters,
  );

  /**
   * 이름 칸. **미사용이면 이름 옆에 「미사용」 라벨을 붙인다**(#358) — 「미사용 포함」을 켜면 그 조건이 무엇을
   * 데려왔는지 알 수 있어야 하고, 칸을 하나 더 두면 표가 하한을 넘긴다(`docs/layout-conventions.md`).
   */
  const nameCell = (row: Mold): ReactNode => (
    <UsageName isActive={row.isActive}>{row.moldName}</UsageName>
  );

  /**
   * 수치 칸 하나. **값이 아니라 «값이 없는 사유»면 흐린 글자로** 세운다 — 실제 수치가 먼저 읽히게.
   * ⛔ 두 사유(적정타수 없음·산출 불가)를 한 말로 합치지 않는다 — 채우면 풀리는 것과 그렇지
   *    않은 것이라 할 일이 다르다(`figureText`).
   */
  const figureCell = (figure: ShotFigure, format: (value: number) => string): ReactNode => {
    const text = figureText(figure, format);

    return figure.kind === 'value' ? (
      text
    ) : (
      <span className="tool-master-figure-missing">{text}</span>
    );
  };

  const usageCell = (row: Mold): ReactNode => {
    const figure = shotUsage(row);

    return isOverUsed(figure) ? (
      <span className="figure-alert">{figureText(figure, ratioText)}</span>
    ) : (
      figureCell(figure, ratioText)
    );
  };

  /**
   * 열 구성. **열을 줄이는 것이 먼저다**(`docs/layout-conventions.md`) — 계약의 `Mold` 에는
   * 필드가 열아홉 있으나 목록에는 일곱만 두고 나머지는 상세로 보낸다.
   *
   * ⭐ 누계 타발수·적정타수는 **사용 가능 타수와 초과율이 같은 사실을 담는다.**
   * ⭐ 공장은 **거르는 축으로 남기고** 칸은 두지 않는다 — 조회 조건과 칩이 그 값을 말한다.
   * ⭐ 사용 여부는 칸이 아니라 **이름에 붙는 표식**이다(아래 `nameCell`).
   *
   * ⭐ **사용자 지정 배치(2026-09-22) — 다음 작업자가 되돌리지 않는다.** 칸 정렬은 표 정렬 규칙(2026-12-05)을 따르고,
   *   열마다 폭을 정해 상자 폭에 비율대로 맞춘다(`BoardTable fit`) — 툴명이 표를 독차지하지 않는다. 툴명이 남는 폭을
   *   다 받으면 넓은 화면에서 툴명과 나머지 칸 사이가 크게 벌어져 한 줄로 읽히지 않았다(실측 캡처).
   *   툴명은 값이 길어 조금 더 받되 다른 칸과 크게 차이 나지 않게 둔다.
   */
  const columns: Column<Mold>[] = [
    /* 줄 아무 곳이나 눌러 고른다 — 코드 칸을 고르는 단추가 감싼다(`BoardTable pick`). */
    { key: 'moldCode', header: t.fields.toolCode, width: '140px' },
    { key: 'moldName', header: t.fields.toolName, width: '180px', render: nameCell },
    {
      key: 'toolTypeCode',
      header: t.fields.toolType,
      align: 'center',
      width: '120px',
      /*
       * 이름표는 사용 중지된 코드도 푼다 — 안 그러면 옛 자료의 유형이 코드로 보인다.
       * ⛔ 못 찾으면 **코드를 그대로** 보인다(G-9) — 「알 수 없음」으로 덮으면 무엇이 걸려
       *    있는지조차 사라져 고칠 값을 못 찾는다.
       */
      render: (row) => codeLabel(row.toolTypeCode, typeSource.entries),
    },
    {
      key: 'pm',
      header: t.fields.pm,
      align: 'center',
      width: '140px',
      /* ⭐ 판정은 서버가 한다 — 화면은 받은 값을 그리기만 한다. */
      render: (row) => <PmBadge judgment={judgePm(row)} />,
    },
    {
      key: 'availableShotCount',
      header: t.fields.availableShotCount,
      align: 'end',
      width: '150px',
      render: (row) => figureCell(availableShots(row), countText),
    },
    {
      key: 'shotUsageRatio',
      header: t.fields.shotUsageRatio,
      align: 'end',
      width: '130px',
      render: usageCell,
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      align: 'center',
      width: '140px',
      render: (row) => codeLabel(row.statusCode, statusOptions),
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.noMatchTitle}
      description={t.empty.noMatchDescription}
      action={
        <Button variant="outlined" onClick={resetAll}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState size="sm" live title={t.empty.noneTitle} description={t.empty.noneDescription} />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.tools}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    /* 빈 목록 안내는 표 밖에 낸다 — 표 안에 두면 넓은 표 가운데에 서서 좁은 구획에서 잘린다. */
    if (items.length === 0) return <div className="tool-master-list-empty">{emptySlot}</div>;

    /*
     * 입고 관리 짜임의 표(사용자 지시 2026-12-11) — 머리줄 고정 · 줄 어디를 눌러도 고르기 · 열 폭 끌기, 아래 쪽 이동.
     * 서버가 쪽으로 나눠 준다 — 「전체 N건 중 M건」 잘림 안내 대신 쪽을 넘긴다.
     */
    return (
      <>
        <BoardTable
          label={t.paneTitle}
          columns={columns}
          rows={items}
          getRowId={(row) => String(row.moldId)}
          widthKey="omf-mes:tool-master:columns:v1"
          fit
          pick={{
            columnKey: 'moldCode',
            label: (row) => row.moldCode,
            currentId: selectedId === null ? null : String(selectedId),
            onPick,
            onUnpick,
          }}
          empty={emptySlot}
        />
        {pageMeta !== null && (
          <PageNav
            meta={pageMeta}
            buttonSize="md"
            onChangePage={onChangePage}
            onChangeSize={onChangePageSize}
          />
        )}
      </>
    );
  };

  const plantSelect = plantSelectOf(plant, draft.plantId, [
    { value: '', label: t.filters.plantAll },
    ...plantOptions,
  ]);

  const filter = (
    <>
      <div className={`filter-bar tool-master-filter${plantSelect === null ? ' is-no-plant' : ''}`}>
        <SearchInput
          label={t.filters.searchLabel}
          placeholder={t.filters.searchPlaceholder}
          value={draft.q}
          onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
          onSearch={(value) => applyDraft({ q: value })}
          clearLabel={messages.common.clear}
        />
        {plantSelect !== null && (
          <SelectField
            label={t.fields.plant}
            options={plantSelect.options}
            value={plantSelect.value}
            onChange={(value) => setDraft((prev) => ({ ...prev, plantId: value }))}
          />
        )}
        <SelectField
          label={t.fields.toolType}
          options={[
            { value: '', label: t.filters.typeAll },
            ...selectableOptions(typeSource, draft.toolTypeCode),
          ]}
          value={draft.toolTypeCode}
          onChange={(value) => setDraft((prev) => ({ ...prev, toolTypeCode: value }))}
        />
        {/*
         * ⭐ 조회·초기화는 **조건 칸과 같은 줄 끝**에 둔다 — 조건을 고른 손이 바로 닿는 자리이고,
         *   줄 반대편 끝으로 멀어지면 한 조회 영역으로 읽히지 않는다.
         *   규범 2-1 — 뜻이 짝인 두 액션이 줄바꿈으로 갈라지지 않게 한 덩어리로 묶는다.
         */}
        <div className="filter-actions tool-master-search-actions">
          <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={resetAll}>
              {messages.common.reset}
            </Button>
          )}
          <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          {/*
           * ⭐ **관리 액션은 구분선 너머에 따로 묶는다**(#350 — 화면 단추는 조회 · 초기화 뒤 구분선 너머).
           *   등록·올리기는 조회 조건이 아니라 자료를 만드는 일이다 — 조회·초기화와 한 무리에 섞이면
           *   「무엇을 누르면 목록이 바뀌는가」가 흐려진다.
           */}
          <span className="inspection-standard-filter-divider" aria-hidden />
          <div className="tool-master-manage-actions">
            {/*
             * 「엑셀 업로드」는 일괄 등록이라 외곽선 + 올리기 표식. 한 건 만들기는 목록 제목 줄 「+ 툴」이다
             * (사용자 결정 2026-12-05 — 새 줄 추가는 모든 메뉴에서 제목 줄 맨 오른쪽).
             */}
            <Button
              variant="outlined"
              leadingIcon={<Icon name="upload" size={18} />}
              onClick={onImport}
            >
              {t.actions.importTools}
            </Button>
          </div>
        </div>
      </div>

      {/*
       * **보이는 칸은 셋이다**(C-6) — 툴 검색 · 공장 · 도구 유형. 정렬과 추가 필터(체크칸 셋)는
       * 「조건 더보기」에 접는다. 둘 다 바꾸는 즉시 나가는 조건이다.
       * `hidden` 은 감싸는 상자에 둔다 — `.filter-bar` 의 display 가 속성을 덮는다.
       */}
      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar tool-master-filter-more">
          {/* 정렬은 목록을 좁히지 않는다 — 모아서 적용할 이유가 없어 고르는 즉시 나간다. */}
          <SelectField
            label={t.filters.sortLabel}
            options={[...SORT_OPTIONS]}
            value={appliedFilters.sort}
            onChange={(value) => onApplyFilters({ ...appliedFilters, sort: toToolSort(value) })}
          />
          {/*
           * ⭐ 체크칸 셋은 「추가 필터」라는 **이름 붙은 한 무리**다(사용자 지정 2026-09-22) — 검색칸
           *   밑에 붙어 검색의 일부로 읽히지 않게, 상자 없이 이름표로만 묶는다. 해제 축이라 변경 즉시 적용한다.
           */}
          <div className="field-cell tool-master-extra">
            <span id={extraLabelId} className="field-label">
              {t.filters.extraLabel}
            </span>
            <div className="check-group" role="group" aria-labelledby={extraLabelId}>
              <Checkbox
                checked={appliedFilters.guaranteedShotCountMissing}
                onChange={(event) =>
                  onApplyFilters({
                    ...appliedFilters,
                    guaranteedShotCountMissing: event.target.checked,
                  })
                }
              >
                {t.filters.guaranteedMissingOnly}
              </Checkbox>
              <Checkbox
                checked={appliedFilters.pmDueOnly}
                onChange={(event) =>
                  onApplyFilters({ ...appliedFilters, pmDueOnly: event.target.checked })
                }
              >
                {t.filters.pmDueOnly}
              </Checkbox>
              <Checkbox
                checked={appliedFilters.includeInactive}
                onChange={(event) =>
                  onApplyFilters({ ...appliedFilters, includeInactive: event.target.checked })
                }
              >
                {messages.common.includeInactive}
              </Checkbox>
            </div>
          </div>
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) => onApplyFilters({ ...appliedFilters, [key]: false })}
      />
    </>
  );

  /*
   * 건수는 목록 상자 제목 줄이 말한다(#350 · 서버가 센 전체). 유형 안내만 표 바로 위에 한 줄로 둔다 —
   * 조건 칸 밑에 붙으면 그 칸만 키가 커져 조회 줄의 입력 상자 높이가 어긋난다. 값이 있을 때는 서지 않는다.
   */
  const list = (
    <>
      {typeNote !== undefined && <p className="tool-master-type-note">{typeNote}</p>}
      {listSlot()}
    </>
  );

  return { filter, list };
};
