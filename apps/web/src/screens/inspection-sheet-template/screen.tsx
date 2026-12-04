import {
  AlertBanner,
  Breadcrumb,
  Button,
  type Column,
  EmptyState,
  Icon,
  Chip,
  PageHeader,
  SearchInput,
  type SortState,
  Table,
} from '@crefle/web-ui';
import type { InspectionSheetLayoutCode, InspectionSheetTemplate } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { useFitColumns } from '../../patterns/column-fit';
import { ItemSelect } from '../../patterns/item-select';
import { useColumnOrder } from '../../patterns/column-grip-order';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { useColumnWidths } from '../../patterns/column-resize';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { OaOnlyGate } from '../../patterns/oa-only-gate';
import { PageNav } from '../../patterns/page-nav';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { Select } from '../../patterns/select';
import { useScopeBusinessUnitIds } from '../../patterns/oa-access';
import {
  PaneHeightSplitter,
  QUALITY_STANDARD_ORIENTATION_KEY,
  useSplitOrientation,
} from '../../patterns/split-orientation';
import {
  PAGE_SIZE,
  type TemplateStatusFilter,
  useBusinessUnitNames,
  useTemplate,
  useTemplates,
  useUserNames,
} from './queries';
import type { StepDraft } from './draft';
import { TemplateBasicDialog, type TemplateBasics } from './basic-dialog';
import { TemplateEditor, TemplateStatusChip } from './template-editor';
import { usePageHub } from '../../patterns/page-hub';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import './layout.css';

const t = messages.inspectionSheetTemplate;
const hubText = messages.common.inspectionHub;

const STATUSES: readonly InspectionSheetTemplate['statusCode'][] = [
  'DRAFT',
  'CONFIRMED',
  'OBSOLETE',
];

/**
 * 사용 여부로 거르기 — 전체 · 사용(기본) · 미사용(#208). 조회 조건의 「사용 유무」 선택 칸이 고른다(사용자 지시 2026-12-04 —
 * 탭 줄 오른쪽 칩에서 옮겼다).
 */
type TemplateUsage = 'all' | 'active' | 'inactive';

/** 작성중 · 확정 판은 사용, 폐기된 판은 미사용이다(#208). */
const isInUse = (row: InspectionSheetTemplate): boolean => row.statusCode !== 'OBSOLETE';

const INITIAL_FILTER = {
  status: '' as TemplateStatusFilter,
  itemId: null as number | null,
  layout: '' as InspectionSheetLayoutCode | '',
  material: '',
  usage: 'active' as TemplateUsage,
  page: 1,
  size: PAGE_SIZE,
};

/** 「초기화」가 견주는 조건만 — 쪽 · 쪽 크기는 조건이 아니다(초기화는 쪽 크기를 남긴다). */
const conditionsOf = (filter: typeof INITIAL_FILTER) => ({
  status: filter.status,
  itemId: filter.itemId,
  layout: filter.layout,
  material: filter.material,
  usage: filter.usage,
});

/** 「조건 더보기」에 접힌 칸(양식 · 상태)의 칩 키(C-6). */
type FoldedKey = 'layout' | 'status';

/** 무엇을 펴 두었나 — 새 기준이거나 목록에서 연 기준. */
type Opened =
  { kind: 'new'; basics: TemplateBasics; seq: number } | { kind: 'existing'; id: number } | null;

/**
 * 검사표 기준(관리웹 · 품질 관리 · W-06-24 · omf-all-around#89). OA 제품 검사표의 모델별 단계·항목·머리 문구를
 * 사업부 관리자가 등록·확정한다. 확정 기준이 있어야 POP 「제품 검사표 입력」에서 그 모델의 검사표가 열린다.
 */
/** OA 공장 전용(omf-all-around#89) — 계정 범위에 OA 공장이 없으면 안내만 보이고 조회를 보내지 않는다. */
interface InspectionSheetTemplateScreenProps {
  /** 검사 기준 탭이 조회 줄 맨 앞에 세우는 검사 유형 칸(omf-all-around#255). */
  typeSelect?: ReactNode;
  /**
   * 새 기준 편집을 이 기본 정보로 바로 연다 — 검사 기준 「기준 추가」 창에서 PQC 를 고르고 품목 · 사업부 · 출력 양식을
   * 채워 「확인」한 OA 계정이 넘어온다(사용자 지시 · #255 · #258). 이 화면의 「새 검사표 기준」 창 「확인」과 같다.
   */
  startBasics?: TemplateBasics;
}

export const InspectionSheetTemplateScreen = ({
  typeSelect,
  startBasics,
}: InspectionSheetTemplateScreenProps) => (
  <OaOnlyGate title={t.title} breadcrumbRoot={t.breadcrumbRoot}>
    <InspectionSheetTemplateScreenBody typeSelect={typeSelect} startBasics={startBasics} />
  </OaOnlyGate>
);

const InspectionSheetTemplateScreenBody = ({
  typeSelect,
  startBasics,
}: InspectionSheetTemplateScreenProps) => {
  const hub = usePageHub();
  /* 좌우 · 상하 배치 · 폭/높이 손잡이 · 창 높이 맞춤 — 검사 기준 탭과 같다(사용자 지시 · #208). 배치는 탭 묶음이 함께 쓴다. */
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:inspection-sheet-template:split', 0.4);
  const layout = useSplitOrientation(QUALITY_STANDARD_ORIENTATION_KEY);
  /* 목록 접기 단추 — 검사 기준 화면과 같은 모양 · 같은 자리(#252 · #255 사용자 지시). 왼쪽에 배치 단추 · 오른쪽 반은 상세 접기. */
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.inspectionStandard.panes.listCollapse,
    expandLabel: messages.inspectionStandard.panes.listExpand,
    detail: split.detail,
    layout: layout.control,
  };
  const statusId = useId();
  const usageId = useId();
  const more = useFilterMore();
  const [statusInput, setStatusInput] = useState<TemplateStatusFilter>('');
  /* 모델 · 양식 · 재료 조건(사용자 지시 · #208). 모델은 칸에서 바로 검색해서 고른다(#226) — 검사 기준 탭의 품목 검색과 같다. */
  const [modelInput, setModelInput] = useState<{ itemId: number; label: string } | null>(null);
  const [layoutInput, setLayoutInput] = useState<InspectionSheetLayoutCode | ''>('');
  const [materialInput, setMaterialInput] = useState('');
  const modelSelectId = useId();
  const layoutFilterId = useId();
  const [filter, setFilter] = useState<{
    status: TemplateStatusFilter;
    itemId: number | null;
    layout: InspectionSheetLayoutCode | '';
    material: string;
    usage: TemplateUsage;
    page: number;
    size: number;
  }>(INITIAL_FILTER);
  /* 확정 일시 정렬 — 걸러 낸 전체 줄을 세운 뒤 쪽을 나눈다(#208). */
  const [sort, setSort] = useState<SortState | null>(null);
  /* 재료는 입력을 멈추면(0.3초) 바로 조회한다 — 「조회」를 한 번 더 누르지 않게(사용자 지시 · #208). */
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilter((prev) =>
        prev.material === materialInput ? prev : { ...prev, material: materialInput, page: 1 },
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [materialInput]);
  const [opened, setOpened] = useState<Opened>(() =>
    startBasics === undefined ? null : { kind: 'new', basics: startBasics, seq: Date.now() },
  );
  /* 넘어온 기본 정보로 새 편집을 열었으면 첫 그리기에 목록 접힘을 건드리지 않는다 — 접기는 「목록 접기」로만(#350). */
  const startsEditing = useRef(startBasics !== undefined);
  /*
   * 조회 조건을 바꾸면 접어 둔 목록을 다시 펼친다 — 거른 결과를 봐야 한다(#255 사용자 지시). 처음 열 때도 고른 기준이
   * 없으니 접힌 채 저장된 목록을 펼친다(검사 유형을 바꿔 넘어온 때 포함). 쪽 · 쪽 크기는 목록이 펼쳐진 때만 바뀐다.
   */
  useEffect(() => {
    if (startsEditing.current) {
      startsEditing.current = false;
      return;
    }
    if (split.collapsed) split.toggleCollapsed();
  }, [filter.status, filter.itemId, filter.layout, filter.material, filter.usage]);
  const [isCreating, setIsCreating] = useState(false);
  const [stepCode, setStepCode] = useState<StepDraft['stepCode'] | null>(null);
  /** 다른 기준을 열면 단계 고름을 처음으로 돌린다. */
  const open = (next: Opened) => {
    setOpened(next);
    setStepCode(null);
  };

  /* 상태는 줄(품목의 가장 높은 버전) 기준으로 거른다 — 서버의 버전 상태 조건으로 거르면 품목 줄이 다른 버전으로 바뀐다(#208). */
  const list = useTemplates('', filter.itemId);
  const detail = useTemplate(opened?.kind === 'existing' ? opened.id : null);
  /*
   * 편집기를 다시 세우는 기준 — 받은 상세가 «실제로 바뀔 때만» 올린다(#208 버그 수정).
   * 받은 시각(`dataUpdatedAt`)으로 세우면 같은 버전을 다시 받기만 해도(버전 비교 창이 같은 상세를 구독) 편집기가
   * 새로 서서 고치던 값과 열린 창이 사라졌다. 조회 라이브러리는 내용이 같으면 같은 객체를 돌려준다.
   */
  const [editorSource, setEditorSource] = useState(detail.data);
  const [editorRevision, setEditorRevision] = useState(0);
  if (detail.data !== editorSource) {
    setEditorSource(detail.data);
    setEditorRevision((revision) => revision + 1);
  }
  const businessUnits = useBusinessUnitNames();
  /*
   * 사용 여부 · 양식 · 재료는 화면이 거른다 — 조건에 맞는 기준을 전부 받아 두었다(#208).
   * 사용 = 작성중 · 확정, 미사용 = 폐기(앞 확정 판은 새 판을 확정하면 폐기된다). 재료는 대소문자 구분 없이 일부만 맞아도 걸린다.
   */
  const materialKeyword = filter.material.trim().toLowerCase();
  /* 접힌 칸(양식 · 상태)에 걸린 조건만 칩으로 — 보이는 칸(검사 유형 · 품목 · 재료)은 칩으로 겹쳐 적지 않는다(C-6). */
  const hiddenChips = [
    ...(filter.layout === ''
      ? []
      : [
          {
            key: 'layout' as const,
            label: t.list.chipLayout(t.layouts[filter.layout] ?? filter.layout),
            removeLabel: t.list.chipRemoveLayout,
          },
        ]),
    ...(filter.status === ''
      ? []
      : [
          {
            key: 'status' as const,
            label: t.list.chipStatus(t.statuses[filter.status] ?? filter.status),
            removeLabel: t.list.chipRemoveStatus,
          },
        ]),
  ];
  const removeHiddenFilter = (key: FoldedKey) => {
    if (key === 'layout') setLayoutInput('');
    else setStatusInput('');
    setFilter((prev) => ({ ...prev, [key]: '', page: 1 }));
  };
  /* 「초기화」는 편집 중인 값이나 걸린 조건이 처음과 다를 때만(사용 유무 포함 — 초기화가 「사용」으로 되돌린다). */
  const isChanged = hasChangedFilters(
    conditionsOf(INITIAL_FILTER),
    {
      status: statusInput,
      itemId: modelInput?.itemId ?? null,
      layout: layoutInput,
      material: materialInput,
      usage: filter.usage,
    },
    conditionsOf(filter),
  );
  const hasFilter =
    filter.layout !== '' ||
    materialKeyword !== '' ||
    filter.status !== '' ||
    filter.itemId !== null ||
    filter.usage !== 'active';
  /*
   * 표는 품목마다 한 줄 — 검사 기준 탭처럼 버전은 상세에서 고른다(사용자 지시 · #208).
   * 줄은 그 품목의 가장 높은 버전으로 그린다. 사용 여부 · 건수도 그 줄 기준이다.
   * 양식 · 재료 · 상태 조건은 가장 높은 버전을 고른 «뒤에» 건다(#208 리뷰 반영) — 먼저 걸면 옛 버전이 그 품목의 줄로 나왔다.
   */
  const latestByItem = new Map<number, InspectionSheetTemplate>();
  for (const row of list.data ?? []) {
    const prev = latestByItem.get(row.itemId);
    if (prev === undefined || row.templateVersion > prev.templateVersion) {
      latestByItem.set(row.itemId, row);
    }
  }
  const itemRows = [...latestByItem.values()].filter(
    (row) =>
      (filter.layout === '' || row.formLayoutCode === filter.layout) &&
      (materialKeyword === '' ||
        (row.materialText ?? '').toLowerCase().includes(materialKeyword)) &&
      (filter.status === '' || row.statusCode === filter.status),
  );
  const filtered = itemRows.filter(
    (row) => filter.usage === 'all' || (filter.usage === 'active') === isInUse(row),
  );
  const sorted =
    sort === null
      ? filtered
      : [...filtered].sort((left, right) => {
          const order = (left.confirmedAt ?? '').localeCompare(right.confirmedAt ?? '');
          return sort.direction === 'ascending' ? order : -order;
        });
  const rows = sorted.slice((filter.page - 1) * filter.size, filter.page * filter.size);
  const userNameOf = useUserNames(rows.map((row) => row.confirmedBy));
  /* 범위 줄이 없으면(제한 없음) OA 공장들의 사업부다(omf-all-around#336). */
  const scopeIds = useScopeBusinessUnitIds();
  const names = businessUnits.data ?? new Map<number, string>();

  /* 연 기준의 품목 — 표의 고른 줄 표시와 상세의 버전 고르기에 쓴다. */
  const openedItemId = detail.data?.itemId ?? null;
  const itemVersions = useTemplates('', openedItemId, openedItemId !== null);
  /* 목록 표는 모든 열을 가운데 정렬한다 — 검사 기준 탭과 같다(#208). */
  const columns: Column<InspectionSheetTemplate>[] = [
    {
      key: 'model',
      align: 'center',
      header: t.columns.itemCode,
      width: '140px',
      render: (row) => (
        /*
         * 품목코드 칸 — 품목명은 옆 칸으로 나눈다(품목 표기 분리).
         * 단추는 키보드·화면 낭독기가 줄을 고르는 길이고, 고른 줄 표시(`aria-current`)가 여기 실린다.
         */
        <button
          type="button"
          className="inspection-sheet-template-open"
          title={`${row.itemCode} ${row.itemName}`}
          aria-label={t.list.openRow(row.itemCode)}
          aria-current={row.itemId === openedItemId ? 'true' : undefined}
          /* 열린 줄을 다시 누르면 상세를 닫는다(사용자 지시 2026-10-30). */
          onClick={() => {
            if (row.itemId === openedItemId) {
              open(null);
              return;
            }
            /* 골라도 목록은 그대로 둔다 — 접기는 사용자가 「목록 접기」로만(#350 사용자 지시). */
            open({ kind: 'existing', id: row.inspectionSheetTemplateId });
          }}
        >
          <span className="inspection-sheet-template-open-code">{row.itemCode}</span>
        </button>
      ),
    },
    {
      key: 'itemName',
      align: 'center',
      header: t.columns.itemName,
      /* 폭을 정하지 않는다 — 남는 폭을 품목명 열이 맡는다(검사 기준 탭과 같다 · #208). */
      render: (row) => <span title={row.itemName}>{row.itemName}</span>,
    },
    {
      key: 'layout',
      align: 'center',
      header: t.columns.layout,
      width: '96px',
      render: (row) => t.layouts[row.formLayoutCode] ?? row.formLayoutCode,
    },
    {
      key: 'status',
      align: 'center',
      header: t.columns.status,
      width: '80px',
      render: (row) => <TemplateStatusChip size="sm" statusCode={row.statusCode} />,
    },
    /* 사용 여부 — 작성중 · 확정은 사용, 폐기는 미사용(사용자 지시 · #208). */
    {
      key: 'usage',
      align: 'center',
      header: t.columns.usage,
      width: '88px',
      render: (row) => (
        <Chip variant="status" size="sm" status={isInUse(row) ? 'success' : 'idle'}>
          {isInUse(row) ? t.list.usageActive : t.list.usageInactive}
        </Chip>
      ),
    },
    /* 재료 · 확정자 — 목록에서 모델을 가르고 누가 확정했는지 본다(사용자 지시 · #208). */
    {
      key: 'material',
      align: 'center',
      header: t.columns.material,
      width: '120px',
      render: (row) => row.materialText ?? '',
    },
    {
      key: 'confirmedBy',
      align: 'center',
      header: t.columns.confirmedBy,
      width: '112px',
      render: (row) =>
        row.confirmedBy === null ? '' : (userNameOf(row.confirmedBy) ?? String(row.confirmedBy)),
    },
    {
      key: 'confirmedAt',
      align: 'center',
      header: t.columns.confirmedAt,
      /* 머리를 누르면 오름 · 내림차순(사용자 지시 · #208). 확정 전인 판(값 없음)은 오름차순 맨 앞이다. */
      sortable: true,
      /* 「2026-10-29 10:02」가 잘리지 않는 폭(#208) */
      width: '152px',
      render: (row) => (
        <span className="inspection-sheet-template-date">
          {row.confirmedAt === null ? '' : (formatPlantDateTime(row.confirmedAt) ?? '')}
        </span>
      ),
    },
  ];

  /* 열 순서·폭은 사용자가 바꾸고 브라우저에 남는다 — 검사 기준 탭 목록과 같다(#208). */
  const ordered = useColumnOrder('omf-mes:inspection-sheet-template:columns:list:order', columns);
  const resizable = useColumnWidths('omf-mes:inspection-sheet-template:columns:list', ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  return (
    <>
      {/* 탭 묶음(품질 기준 정보) 안이면 탭 막대가 화면 이름을 말한다 — 경로·제목을 세우지 않는다(#208 · 검사 기준 탭과 같다). */}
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
      {/*
       * 조회 조건 — 검사 기준 탭과 같은 한 줄: 양식 · 상태 · 품목 · 재료 → (오른쪽) 조회 · 초기화 | 새 기준 등록(사용자 지시 · #208).
       */}
      <section ref={aboveRef} className="pane inspection-sheet-template-search" role="search">
        <form
          className="filter-bar"
          onSubmit={(event) => {
            event.preventDefault();
            setFilter((prev) => ({
              ...prev,
              status: statusInput,
              itemId: modelInput?.itemId ?? null,
              layout: layoutInput,
              material: materialInput,
              page: 1,
            }));
          }}
        >
          {/* 검사 기준 탭 안에서는 맨 앞에 검사 유형 칸이 선다(omf-all-around#255). */}
          {typeSelect}
          {/* 순서: 품목 검색 → 재료 검색 → (조건 더보기) 양식 선택 · 상태 선택(사용자 지시 · #208 · C-6). */}
          {/* 모델 — 칸에서 바로 검색해서 고른다(#226). 고르면 바로 조회하고(#208) 「전체」는 종전 × 자리다. */}
          <div className="field-cell search-select-cell">
            <label className="field-label" htmlFor={modelSelectId}>
              {t.list.model}
            </label>
            <ItemSelect
              id={modelSelectId}
              /* 칸 글자는 종전처럼 「코드 이름」이다. */
              selectedOption={
                modelInput === null
                  ? null
                  : { value: String(modelInput.itemId), label: modelInput.label }
              }
              leadingOptions={[{ value: '', label: t.list.all }]}
              value={modelInput === null ? '' : String(modelInput.itemId)}
              placeholder={t.list.all}
              onItemChange={(picked) => {
                setModelInput({
                  itemId: picked.itemId,
                  label: `${picked.itemCode} ${picked.itemName}`,
                });
                setFilter((prev) => ({ ...prev, itemId: picked.itemId, page: 1 }));
              }}
              onChange={(value) => {
                if (value !== '') return;
                setModelInput(null);
                setFilter((prev) => ({ ...prev, itemId: null, page: 1 }));
              }}
            />
          </div>
          {/* 재료 — 품목 칸과 같은 검색 칸(돋보기 · 지우기 · 사용자 지시 · #208). 치는 대로 0.3초 뒤 조회된다. */}
          <SearchInput
            label={t.list.material}
            placeholder={t.list.materialPlaceholder}
            value={materialInput}
            clearLabel={t.list.materialClear}
            onChange={(event) => setMaterialInput(event.target.value)}
            onSearch={() => setFilter((prev) => ({ ...prev, material: materialInput, page: 1 }))}
            onClear={() => setMaterialInput('')}
          />
          {/* 사용 유무 — 처음은 「사용」(폐기한 기준은 숨김). 고르면 바로 조회한다(탭 줄 칩에서 옮김 · 사용자 지시 2026-12-04). */}
          <div className="field-cell inspection-sheet-template-status-filter">
            <label className="field-label" htmlFor={usageId}>
              {t.list.usageSelect}
            </label>
            <Select
              id={usageId}
              options={[
                { value: 'all', label: t.list.statusAll },
                { value: 'active', label: t.list.usageActive },
                { value: 'inactive', label: t.list.usageInactive },
              ]}
              value={filter.usage}
              onChange={(value) => {
                const usage = value as TemplateUsage;
                setFilter((prev) => ({ ...prev, usage, page: 1 }));
              }}
            />
          </div>
          <div className="filter-actions field-cell-unlabeled">
            <Button type="submit" variant="filled">
              {messages.common.search}
            </Button>
            {/* 초기화 — 입력과 적용된 조건을 처음으로(사용 여부는 「사용」) 되돌린다. 검사 기준 탭과 같다. */}
            {isChanged && (
              <Button
                variant="outlined"
                onClick={() => {
                  setStatusInput('');
                  setModelInput(null);
                  setLayoutInput('');
                  setMaterialInput('');
                  setFilter((prev) => ({ ...INITIAL_FILTER, size: prev.size }));
                }}
              >
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
            <span className="inspection-standard-filter-divider" aria-hidden />
            <Button
              variant="filled"
              leadingIcon={<Icon name="add" size={18} />}
              /* 기본 정보 팝업만 연다 — 뒤 상세 칸은 「확인」 전까지 그대로 둔다(버그 수정 · #208). */
              onClick={() => setIsCreating(true)}
            >
              {t.list.add}
            </Button>
          </div>
        </form>
        {/* `hidden` 은 감싸는 상자에 둔다 — `.filter-bar` 의 display 가 속성을 덮는다. 고르면 바로 걸려 폼 밖에 둔다. */}
        <div id={more.id} className="inspection-standard-filter-more" hidden={!more.isOpen}>
          <div className="filter-bar">
            <div className="field-cell inspection-sheet-template-status-filter">
              <label className="field-label" htmlFor={layoutFilterId}>
                {t.list.layout}
              </label>
              <Select
                id={layoutFilterId}
                options={[
                  { value: '', label: t.list.layoutAll },
                  ...(['OP', 'PP'] as const).map((code) => ({
                    value: code,
                    label: t.layouts[code] ?? code,
                  })),
                ]}
                value={layoutInput}
                onChange={(value) => {
                  const layout = value as InspectionSheetLayoutCode | '';
                  setLayoutInput(layout);
                  setFilter((prev) => ({ ...prev, layout, page: 1 }));
                }}
              />
            </div>
            <div className="field-cell inspection-sheet-template-status-filter">
              <label className="field-label" htmlFor={statusId}>
                {t.list.status}
              </label>
              <Select
                id={statusId}
                options={[
                  { value: '', label: t.list.statusAll },
                  ...STATUSES.map((code) => ({ value: code, label: t.statuses[code] ?? code })),
                ]}
                value={statusInput}
                onChange={(value) => {
                  const status = value as TemplateStatusFilter;
                  setStatusInput(status);
                  setFilter((prev) => ({ ...prev, status, page: 1 }));
                }}
              />
            </div>
          </div>
        </div>
        <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={removeHiddenFilter} />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split inspection-standard-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section
          className="pane inspection-sheet-template-list-pane quality-standard-list-pane"
          aria-label={t.list.heading}
        >
          <PaneListHead
            title={t.list.heading}
            collapse={{
              ...listCollapse,
              count: list.data === undefined ? undefined : sorted.length,
            }}
          />
          {list.isError && (
            <AlertBanner variant="error">
              {t.list.loadFailed}{' '}
              <Button size="sm" variant="text" onClick={() => void list.refetch()}>
                {t.list.retry}
              </Button>
            </AlertBanner>
          )}
          {/*
           * 줄 아무 곳이나 눌러도 고른다 — 눌린 줄의 모델 단추로 넘긴다(검사 기준 탭과 같다 · #208).
           * 키보드·화면 낭독기는 그 단추 하나로 고른다.
           */}
          <div
            ref={fit.ref}
            className="inspection-queue-table inspection-standard-table-box inspection-sheet-template-rows"
            style={resizable.style}
            onClick={(event) => {
              const target = event.target as Element;
              if (target.closest('button, a, input, select, textarea') !== null) return;
              target
                .closest('tbody tr')
                ?.querySelector<HTMLButtonElement>('.inspection-sheet-template-open')
                ?.click();
            }}
          >
            <Table
              caption={<span className="inspection-sheet-template-caption">{t.list.caption}</span>}
              density="compact"
              columns={fit.columns}
              rows={rows}
              sort={sort}
              onSortChange={(next) => {
                setSort(next);
                setFilter((prev) => ({ ...prev, page: 1 }));
              }}
              getRowId={(row) => String(row.inspectionSheetTemplateId)}
              empty={
                <EmptyState
                  size="sm"
                  live
                  icon={list.isPending ? undefined : <PaneEmptyIcon name="assignment" />}
                  title={
                    list.isPending
                      ? t.list.loading
                      : hasFilter || (list.data?.length ?? 0) > 0
                        ? t.list.emptyFiltered
                        : t.list.empty
                  }
                />
              }
            />
          </div>
          {list.data !== undefined && (
            /* 쪽 이동은 다섯 목록이 같은 모양 · 같은 단추 크기 — 검사 기준 목록 기준(사용자 지시 · #208). */
            <PageNav
              meta={{ page: filter.page, size: filter.size, total: sorted.length }}
              buttonSize="md"
              onChangePage={(page) => setFilter((prev) => ({ ...prev, page }))}
              onChangeSize={(size) => setFilter((prev) => ({ ...prev, size, page: 1 }))}
            />
          )}
        </section>

        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          collapse={{ ...listCollapse, count: list.data === undefined ? undefined : sorted.length }}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={hubText.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            collapse={listCollapse}
          />
        )}

        <div className="inspection-sheet-template-detail quality-standard-detail">
          {opened === null && (
            <section className="pane">
              {/* 둥근 바탕 위 아이콘 · 제목 · 설명 — 검사 기준 탭과 같다(#208). */}
              <EmptyState
                size="sm"
                icon={
                  <span className="inspection-standard-empty-icon">
                    <Icon name="assignment" size={20} />
                  </span>
                }
                title={t.list.selectTitle}
                description={t.list.selectHint}
              />
            </section>
          )}
          {opened?.kind === 'new' && (
            <TemplateEditor
              key={`new-${opened.seq}`}
              template={null}
              initialBasics={opened.basics}
              businessUnitIds={scopeIds}
              businessUnitNames={names}
              stepCode={stepCode}
              onStepChange={setStepCode}
              onOpened={(id) => setOpened({ kind: 'existing', id })}
              onClose={() => open(null)}
            />
          )}
          {opened?.kind === 'existing' && detail.isError && (
            <AlertBanner variant="error">{t.editor.loadFailed}</AlertBanner>
          )}
          {opened?.kind === 'existing' && detail.isPending && (
            <p className="field-note">{t.editor.loading}</p>
          )}
          {opened?.kind === 'existing' && detail.data !== undefined && (
            <TemplateEditor
              /* 저장·확정 뒤 다시 받은 상세로 입력을 새로 채운다 — 서버가 정한 순번·상태가 화면과 같아지게. */
              key={`${opened.id}-${String(editorRevision)}`}
              template={detail.data}
              versions={itemVersions.data ?? []}
              onSelectVersion={(id) => open({ kind: 'existing', id })}
              businessUnitIds={scopeIds}
              businessUnitNames={names}
              stepCode={stepCode}
              onStepChange={setStepCode}
              onOpened={(id) => setOpened({ kind: 'existing', id })}
              onClose={() => open(null)}
            />
          )}
        </div>
      </div>
      {isCreating && (
        <TemplateBasicDialog
          initial={{
            templateCode: '',
            templateName: '',
            itemId: null,
            itemLabel: '',
            businessUnitId: scopeIds[0] ?? null,
            formLayoutCode: 'OP',
          }}
          businessUnitIds={scopeIds}
          businessUnitNames={names}
          onCancel={() => setIsCreating(false)}
          onConfirm={(basics) => {
            setIsCreating(false);
            open({ kind: 'new', basics, seq: Date.now() });
          }}
        />
      )}
    </>
  );
};
