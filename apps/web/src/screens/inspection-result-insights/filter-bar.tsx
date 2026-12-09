import { Button, Checkbox, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';
import { periodProblem, type InspectionInsightFilters } from './filters';
import { useItemNames } from './item-names';

const t = messages.inspectionResultInsights.filter;
/* 접힌 칸 칩의 라벨 — 대상 이름(목록 머리글 · 상세 라벨)이다. 칸 라벨의 「선택 · 검색」 같은 동작 낱말을 싣지 않는다. */
const chipLabels = {
  process: messages.inspectionResultInsights.detail.fields.process,
  calibration: messages.inspectionResultInsights.measurement.columns.calibration,
  item: messages.inspectionResultInsights.overview.columns.item,
};

export interface InspectionFilterOption {
  value: string;
  label: string;
}

export interface InspectionFilterOptions {
  inspectionType: readonly InspectionFilterOption[];
  process: readonly InspectionFilterOption[];
  judgment: readonly InspectionFilterOption[];
}

interface InspectionInsightFilterBarProps {
  appliedFilters: InspectionInsightFilters;
  /** 처음 값 — 초기화가 되돌리는 값(오늘 · 오늘). 「초기화」는 이것과 다를 때만 보인다(C-6). */
  defaults: InspectionInsightFilters;
  options: InspectionFilterOptions;
  onSearch: (filters: InspectionInsightFilters) => void;
  onReset: () => void;
  /** 「불량 분석」 탭이면 분석이 쓰지 않는 판정 · LOT 번호 칸을 두지 않는다. 기본은 「검사 결과」 탭. */
  tab?: 'results' | 'analysis';
}

const optional = (options: readonly InspectionFilterOption[]): InspectionFilterOption[] => [
  { value: '', label: t.all },
  ...options,
];

const ALL_ITEMS: InspectionFilterOption[] = [{ value: '', label: t.all }];

type HiddenKey = 'processId' | 'calibrationExpired' | 'itemId' | 'finalRoundOnly';

/** 접힌 칸 칩 한 개 — 「라벨: 값」 한 줄, × 의 접근명은 「〈라벨〉 조건 제거」. */
const chipOf = (key: HiddenKey, label: string, value: string): HiddenFilterChip<HiddenKey> => ({
  key,
  label: `${label}: ${value}`,
  removeLabel: messages.common.filterMore.remove(label),
});

export const InspectionInsightFilterBar = ({
  appliedFilters,
  defaults,
  options,
  onSearch,
  onReset,
  tab = 'results',
}: InspectionInsightFilterBarProps) => {
  const isAnalysis = tab === 'analysis';
  const [draft, setDraft] = useState(appliedFilters);
  const id = useId();
  /*
   * 아랫줄(기간 · LOT 밖 조건)은 「조건 더보기」로 접어 둔다(사용자 2026-10-30 · C-6). 늘 접힌 채로 들어오고, 걸린 조건은
   * 아래 칩으로 알린다 — × 는 그 조건만 풀어 바로 조회한다.
   */
  const more = useFilterMore();
  const fitSearchRef = useFitPlaceholderWidth(t.lotNoPlaceholder);
  const {
    from,
    to,
    inspectionTypeCode,
    itemId,
    processId,
    overallJudgmentCode,
    lotNo,
    calibrationExpired,
    finalRoundOnly,
  } = appliedFilters;

  useEffect(() => {
    setDraft({
      from,
      to,
      inspectionTypeCode,
      itemId,
      processId,
      overallJudgmentCode,
      lotNo,
      finalRoundOnly,
      calibrationExpired,
    });
  }, [
    from,
    to,
    inspectionTypeCode,
    itemId,
    processId,
    overallJudgmentCode,
    lotNo,
    calibrationExpired,
    finalRoundOnly,
  ]);

  /* LOT 번호가 있으면 기간을 비워 둘 수 있다(omf-all-around#85). 한쪽만 고르면 막는다. */
  const problem = periodProblem(draft);
  const reason =
    problem === 'REQUIRED'
      ? t.periodRequired
      : problem === 'PAIR'
        ? t.periodPair
        : problem === 'REVERSED'
          ? t.periodReversed
          : null;
  /*
   * 안내 줄(LOT · 회차 · 검사 유형 안내)은 뺐다(사용자 2026-11-02). 기간이 잘못돼 [조회]가 막힐 때만 그 까닭을 보인다.
   */
  const note = reason;
  /* 윗줄 선택 칸 — 검사 유형 → 판정(판정은 주소 · 조건에만 있고 칸이 없었다 · 사용자 2026-12-07). */
  const selects = (
    [
      [t.inspectionType, 'inspectionTypeCode', optional(options.inspectionType)],
      [t.judgment, 'overallJudgmentCode', optional(options.judgment)],
    ] as const
  ).filter(([, key]) => !(isAnalysis && key === 'overallJudgmentCode'));

  /* 접힌 칸 칩의 값 — 펼친 칸이 보이는 글자와 같다(품목은 품목코드 · 품목명). */
  const appliedItemId = itemId === '' ? undefined : Number(itemId);
  const itemNames = useItemNames([appliedItemId]);
  const labelIn = (values: readonly InspectionFilterOption[], value: string): string =>
    values.find((option) => option.value === value)?.label ?? value;
  const hiddenChips: HiddenFilterChip<HiddenKey>[] = [
    ...(processId === ''
      ? []
      : [chipOf('processId', chipLabels.process, labelIn(options.process, processId))]),
    ...(calibrationExpired === ''
      ? []
      : [
          chipOf(
            'calibrationExpired',
            chipLabels.calibration,
            calibrationExpired === 'only' ? t.calibrationOnly : t.calibrationExclude,
          ),
        ]),
    ...(appliedItemId === undefined
      ? []
      : [
          chipOf(
            'itemId',
            chipLabels.item,
            itemNames.get(appliedItemId)?.label ?? messages.common.reference.loading,
          ),
        ]),
    /* 「최종 회차만」은 처음 켜져 있다 — 끈 채 접혀 있을 때만 알린다. × 는 다시 켠다. */
    ...(finalRoundOnly
      ? []
      : [
          {
            key: 'finalRoundOnly' as const,
            label: t.allRounds,
            removeLabel: messages.common.filterMore.remove(t.finalRoundOnly),
          },
        ]),
  ];

  /* 「초기화」는 바뀐 것이 있을 때만(C-6) — 편집 중인 값이나 조회에 쓰인 값(판정 칩 포함)이 처음 값과 다를 때. */
  const isChanged = hasChangedFilters(defaults, draft, appliedFilters);
  /* 편집 상태도 함께 처음으로 — 조회에 쓰인 값이 이미 처음 값이면 주소가 바뀌지 않아 되돌림이 깨어나지 않는다. */
  const reset = (): void => {
    setDraft(defaults);
    onReset();
  };

  return (
    <div className="filter-bar inspection-results-filter">
      {/*
       * 윗줄 — 시작일 · 종료일 → 검사 유형 → 판정 → LOT 번호, 바로 뒤 [조회] [초기화] [조건 더보기]
       * (사용자 2026-12-07 개편 안 A). LOT 옆 따로 서던 [검색]은 [조회]와 같은 일이라 뺐다 — 스캐너의 Enter 는 그대로 조회한다.
       * 「불량 분석」 탭에는 판정 · LOT 번호 칸이 없다(사용자 지시 2026-12-09 탭 분리).
       */}
      <div className="inspection-results-filter-row">
        {/* LOT 번호가 없으면 기간 없이 조회하지 못한다(`periodProblem`) — 그때만 필수 표시. */}
        <DateRangeFields
          startLabel={t.from}
          endLabel={t.to}
          required={draft.lotNo.trim() === ''}
          from={draft.from}
          to={draft.to}
          onChange={(from, to) => setDraft((current) => ({ ...current, from, to }))}
        />
        {selects.map(([label, key, values]) => (
          <div className="field-cell inspection-results-select" key={key}>
            <label className="field-label" htmlFor={`${id}-${key}`}>
              {label}
            </label>
            <Select
              id={`${id}-${key}`}
              value={draft[key]}
              options={[...values]}
              onChange={(value) => setDraft((current) => ({ ...current, [key]: value }))}
            />
          </div>
        ))}
        {/* LOT 칸은 흐린 글자가 다 보이는 폭(`useFitPlaceholderWidth`) — 바코드 스캐너의 Enter 는 바로 조회한다. */}
        {!isAnalysis && (
          <TextField
            leadingIcon={<Icon name="search" size={18} />}
            containerClassName={`${FIT_PLACEHOLDER_CLASS} inspection-results-lot`}
            ref={fitSearchRef}
            label={t.lotNo}
            placeholder={t.lotNoPlaceholder}
            value={draft.lotNo}
            onChange={(event) => setDraft((current) => ({ ...current, lotNo: event.target.value }))}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && reason === null) onSearch(draft);
            }}
          />
        )}
        <div className="form-actions inspection-results-filter-actions">
          <Button disabled={reason !== null} onClick={() => onSearch(draft)}>
            {t.search}
          </Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {t.reset}
            </Button>
          )}
          <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
        </div>
      </div>
      {/* 아랫줄 — 품목 → 공정 → 교정 상태 → 최종 회차만. `hidden` 은 감싸는 상자에 둔다. */}
      <div id={more.id} className="inspection-results-filter-detail" hidden={!more.isOpen}>
        {/* 품목은 9천여 건이라 칸이 서버에서 쪽으로 받아 칸 안에서 검색해 고른다(`ItemSelect` · omf-all-around#226). */}
        <div className="field-cell inspection-results-filter-item">
          <label className="field-label" htmlFor={`${id}-itemId`}>
            {t.item}
          </label>
          <ItemSelect
            id={`${id}-itemId`}
            includeInactive
            leadingOptions={ALL_ITEMS}
            value={draft.itemId}
            onChange={(itemId) => setDraft((current) => ({ ...current, itemId }))}
          />
        </div>
        <div className="field-cell inspection-results-select">
          <label className="field-label" htmlFor={`${id}-processId`}>
            {t.process}
          </label>
          <Select
            id={`${id}-processId`}
            value={draft.processId}
            options={optional(options.process)}
            onChange={(value) => setDraft((current) => ({ ...current, processId: value }))}
          />
        </div>
        <div className="field-cell inspection-results-select">
          <label className="field-label" htmlFor={`${id}-calibration`}>
            {t.calibration}
          </label>
          <Select
            id={`${id}-calibration`}
            value={draft.calibrationExpired}
            options={[
              { value: '', label: t.all },
              { value: 'only', label: t.calibrationOnly },
              { value: 'exclude', label: t.calibrationExclude },
            ]}
            onChange={(value) =>
              setDraft((current) => ({
                ...current,
                calibrationExpired: value as InspectionInsightFilters['calibrationExpired'],
              }))
            }
          />
        </div>
        <div className="field-cell field-cell-unlabeled inspection-results-final-round">
          <Checkbox
            checked={draft.finalRoundOnly}
            onChange={(event) =>
              setDraft((current) => ({ ...current, finalRoundOnly: event.target.checked }))
            }
          >
            {t.finalRoundOnly}
          </Checkbox>
        </div>
      </div>
      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) =>
          onSearch(
            key === 'finalRoundOnly'
              ? { ...appliedFilters, finalRoundOnly: true }
              : { ...appliedFilters, [key]: '' },
          )
        }
      />
      {/* 기간이 잘못돼 [조회]가 막힐 때만 그 까닭을 보인다(사용자 2026-11-02). */}
      {note !== null && (
        <div className="inspection-results-filter-footer">
          <p className="iqc-inspection-action-note" data-tone="info" role="status">
            <Icon name="info" size={14} aria-hidden />
            {note}
          </p>
        </div>
      )}
    </div>
  );
};
