import {
  AlertBanner,
  Button,
  Checkbox,
  Chip,
  type Column,
  EmptyState,
  Icon,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import { ManagedTable } from '../../patterns/managed-table';
import { type MasterDataPlant, plantSelectOf } from '../../patterns/master-data-plant';
import { UsageChip } from '../../patterns/usage-chip';
import { CalibrationBadge } from './calibration-badge';
import { judgeCalibration } from './calibration-status';
import {
  type CodeOption,
  codeLabel,
  defaultGaugeFilters,
  DISPOSED_STATUS_CODE,
} from './code-options';
import { SelectField } from './select-field';
import { StatusChip } from './status-chip';
import type { Equipment, GaugeFilters, GaugeUsageFilter } from './types';

export interface GaugeListPaneProps {
  items: Equipment[];
  isLoading: boolean;
  appliedFilters: GaugeFilters;
  onApplyFilters: (next: GaugeFilters) => void;
  plantOptions: CodeOption[];
  /** 사용자 데이터 범위의 공장 — 고를 공장이 하나뿐이면 칸을 감춘다 */
  plant: MasterDataPlant;
  statusOptions: CodeOption[];
  /** 오늘. **인자로 받는다** — 화면이 시각을 읽으면 시험이 날짜에 흔들린다 */
  today: string;
  /** 고를 수 있는 계측기 유형. 서버의 코드값 목록에서 온다 */
  typeOptions: CodeOption[];
  /** 유형 목록의 한계(잘림·실패) 안내. 없으면 붙이지 않는다 */
  typeOptionsNote?: string;
  /** 서버가 목록을 잘랐는가 — 밀림 조건이 무엇을 덮는지가 달라진다 */
  isTruncated: boolean;
  onAdd: () => void;
  onEdit: (gauge: Equipment) => void;
  /**
   * 위 줄 라벨 건수를 셀 목록 — 사용 여부 · 검교정 조건만 뺀 같은 조회. 불러오는 중 · 실패 · 잘림이면 `undefined`
   * (그때는 건수 없이 이름만 보인다).
   */
  countItems: Equipment[] | undefined;
  /** 고른 계측기. 없으면 `null` */
  selectedId: number | null;
  /** 줄을 누르면 고른다 — 고른 줄을 다시 누르면 `null` 로 푼다 */
  onSelect: (equipmentId: number | null) => void;
  loadError: ReactNode;
}

const t = messages.gaugeMaster;

/**
 * 「조회」를 눌러야 나가는 조건. **「폐기 포함」 · 위 줄 라벨(검교정 밀림 · 사용 여부)은 여기 없다** — 바꾸는 즉시 나간다.
 *
 * ⛔ **한 벌을 나눠 갖지 않는다.** 초안이 즉시 적용되는 조건까지 품으면, 체크칸을 켠 뒤
 * 「조회」를 누를 때 초안에 남아 있던 옛 값이 방금 켠 것을 조용히 되돌린다.
 * 여기 없는 것은 되돌릴 수도 없다.
 */
interface DraftFilters {
  q: string;
  plantId: string;
  equipmentTypeCode: string;
}

const draftOf = (filters: GaugeFilters): DraftFilters => ({
  q: filters.q,
  plantId: filters.plantId,
  equipmentTypeCode: filters.equipmentTypeCode,
});

/** 사용 여부 라벨 — 「사용」이 눌린 것이 처음 값(사용 중인 것만). 눌린 라벨을 다시 누르면 풀려 전체가 된다. */
const USAGE_CHIPS: readonly { value: Exclude<GaugeUsageFilter, 'all'>; label: string }[] = [
  { value: 'active', label: t.filters.usageActive },
  { value: 'inactive', label: t.filters.usageInactive },
];

const hasAnyFilter = (filters: GaugeFilters): boolean =>
  filters.q !== '' ||
  filters.plantId !== '' ||
  filters.equipmentTypeCode !== '' ||
  filters.overdueOnly ||
  filters.usage !== 'active' ||
  filters.includeDisposed;

/** 밀린 것 — 「아직 안 함」과 「만료」를 함께 잡는다. 둘 다 채워야 할 것이다. */
const isOverdue = (gauge: Equipment, today: string): boolean => {
  const { status } = judgeCalibration(gauge, today);

  return status === 'never' || status === 'expired';
};

/**
 * 조회 조건과 목록 — 조회 상자 · 목록 상자에 따로 담도록 둘로 나눠 돌려준다(#350 통일 배치 · 툴 마스터와 같다).
 */
export const useGaugeListPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  plantOptions,
  plant,
  statusOptions,
  today,
  typeOptions,
  typeOptionsNote,
  isTruncated,
  onAdd,
  onEdit,
  countItems,
  selectedId,
  onSelect,
  loadError,
}: GaugeListPaneProps): {
  toolbar: ReactNode;
  filter: ReactNode;
  list: ReactNode;
  /** 목록 제목 건수 — 화면이 거르는 조건(검교정 밀림 · 미사용)이 걸리면 보이는 줄 수, 아니면 `undefined` */
  visibleCount: number | undefined;
} => {
  // 트리거 모델: 편집은 모아서 적용, 「폐기 포함」 · 위 줄 라벨은 즉시.
  const [draft, setDraft] = useState<DraftFilters>(draftOf(appliedFilters));
  const { q: appliedQ, plantId: appliedPlantId, equipmentTypeCode: appliedType } = appliedFilters;

  /* 밖에서 조건이 되돌려지면(초기화) 초안도 그것을 따라간다. */
  useEffect(() => {
    setDraft({ q: appliedQ, plantId: appliedPlantId, equipmentTypeCode: appliedType });
  }, [appliedQ, appliedPlantId, appliedType]);

  /** 초안을 지금 적용된 조건 «위에» 얹는다 — 즉시 적용된 체크칸을 건드리지 않는다. */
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
    setDraft(draftOf(defaultGaugeFilters));
    onApplyFilters(defaultGaugeFilters);
  };

  /* 「초기화」는 편집 중이거나 적용된 조건이 처음 값과 다를 때만 보인다. */
  const isChanged = hasChangedFilters(
    defaultGaugeFilters,
    { ...appliedFilters, ...draft },
    appliedFilters,
  );

  /*
   * ⚠ **밀림 조건은 화면이 건다** — 「아직 안 함」과 「만료」를 함께 잡는 질의 조건이 계약에
   * 없고, 「만료」는 애초에 저장된 값이 아니라 화면이 오늘과 견줘 판정하는 것이다(스펙 §5-2).
   */
  const plantSelect = plantSelectOf(plant, draft.plantId, [
    { value: '', label: t.filters.plantAll },
    ...plantOptions,
  ]);

  /* 「미사용」만 보기도 화면이 거른다 — 서버에는 「미사용 포함」만 있다. */
  const visible = items.filter(
    (gauge) =>
      (!appliedFilters.overdueOnly || isOverdue(gauge, today)) &&
      (appliedFilters.usage !== 'inactive' || !gauge.isActive),
  );

  /* 모든 열은 가운데 정렬(#369 사용자 지시). 공장은 사용자 데이터 범위로 정해져 열로 두지 않는다. */
  const columns: Column<Equipment>[] = [
    {
      key: 'equipmentCode',
      header: t.fields.gaugeCode,
      width: '100px',
      align: 'center',
      /* 줄 아무 곳이나 눌러 고른다(#369 사용자 지시). 고른 줄 표시는 이 칸의 `data-selected` 로 건다. */
      render: (row) => (
        <span data-selected={row.equipmentId === selectedId ? 'true' : undefined}>
          {row.equipmentCode}
        </span>
      ),
    },
    { key: 'equipmentName', header: t.fields.gaugeName, width: '120px', align: 'center' },
    {
      key: 'equipmentTypeCode',
      header: t.fields.gaugeType,
      width: '100px',
      align: 'center',
      render: (row) => codeLabel(row.equipmentTypeCode, typeOptions),
    },
    {
      key: 'calibration',
      header: t.fields.calibration,
      width: '130px',
      align: 'center',
      render: (row) => <CalibrationBadge judgment={judgeCalibration(row, today)} />,
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      width: '90px',
      align: 'center',
      render: (row) => <StatusChip statusCode={row.statusCode} statusOptions={statusOptions} />,
    },
    {
      key: 'isActive',
      header: t.fields.usageColumn,
      width: '70px',
      align: 'center',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
    {
      key: 'manage',
      header: t.fields.manage,
      width: '110px',
      align: 'center',
      /*
       * 수정은 줄 고르기와 따로 둔다(#369 사용자 지시) — 단추 누름은 줄 고르기로 번지지 않는다.
       * 모양 · 자리는 다른 목록의 「관리」 칸(공통코드 관리 · 불량코드)과 같게: 표와 함께 구르는 테두리 작은 단추.
       */
      /* 폐기된 계측기는 서버가 수정을 막는다 — 창을 열어 헛걸음하지 않게 사유와 함께 잠근다. */
      render: (row) => (
        <span className="gauge-master-edit-cell">
          <Button
            variant="outlined"
            size="sm"
            leadingIcon={<Icon name="edit" size={16} aria-hidden />}
            aria-label={t.actions.editRow(row.equipmentCode)}
            disabled={row.statusCode === DISPOSED_STATUS_CODE}
            title={
              row.statusCode === DISPOSED_STATUS_CODE ? t.actionReasons.disposedNoEdit : undefined
            }
            onClick={() => onEdit(row)}
          >
            {t.fields.edit}
          </Button>
        </span>
      ),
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
        <div role="status" aria-label={t.loading.gauges}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <ManagedTable
        storageKey="omf-mes:gauge-master:columns:v2"
        className="gauge-master-table"
        caption={<span className="gauge-master-table-caption">{t.paneTitle}</span>}
        columns={columns}
        rows={visible}
        getRowId={(row) => String(row.equipmentId)}
        scrollX
        onRowClick={(row) => onSelect(row.equipmentId === selectedId ? null : row.equipmentId)}
        empty={emptySlot}
      />
    );
  };

  const filter =
    (
      /*
       * 차례: 공장 · 계측기 유형 · 계측기 검색 · 폐기 포함, 단추 묶음은 줄 오른쪽 끝(#369 사용자 지시).
       * 검교정 밀림 · 사용 여부는 위 줄 라벨로 건다(`toolbar` · 사용자 지시).
       */
      <div className="filter-bar gauge-master-filter">
        {/* 공장은 사용자 데이터 범위로 정해진다 — 고를 공장이 하나뿐이면 칸을 두지 않는다(툴 마스터와 같다). */}
        {plantSelect !== null && (
          <SelectField
            label={t.fields.plant}
            options={plantSelect.options}
            value={plantSelect.value}
            onChange={(value) => setDraft((prev) => ({ ...prev, plantId: value }))}
          />
        )}
        <SelectField
          label={t.fields.gaugeType}
          options={[{ value: '', label: t.filters.typeAll }, ...typeOptions]}
          value={draft.equipmentTypeCode}
          onChange={(value) => setDraft((prev) => ({ ...prev, equipmentTypeCode: value }))}
          note={typeOptionsNote}
        />
        <SearchInput
          containerClassName="gauge-master-search"
          label={t.filters.searchLabel}
          placeholder={t.filters.searchPlaceholder}
          value={draft.q}
          onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
          onSearch={(value) => applyDraft({ q: value })}
          clearLabel={messages.common.clear}
        />
        {/* 해제 축이라 변경 즉시 적용한다 — 접지 않고 늘 보인다(#369 사용자 지시 · 공통코드의 「미사용 포함」과 같은 자리). */}
        <div className="field-cell field-cell-unlabeled gauge-master-disposed">
          <Checkbox
            checked={appliedFilters.includeDisposed}
            onChange={(event) =>
              onApplyFilters({ ...appliedFilters, includeDisposed: event.target.checked })
            }
          >
            {t.filters.includeDisposed}
          </Checkbox>
        </div>
        <div className="field-cell field-cell-unlabeled gauge-master-filter-actions">
          <div className="filter-actions">
            <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
            {isChanged && (
              <Button variant="outlined" onClick={resetAll}>
                {messages.common.reset}
              </Button>
            )}
            {/* 등록은 조회 조건이 아니라 자료를 만드는 일이다 — 구분선 너머에 따로(#350 · 툴 마스터와 같은 자리). */}
            <span className="inspection-standard-filter-divider" aria-hidden />
            <Button leadingIcon={<Icon name="add" size={18} />} onClick={onAdd}>
              {t.actions.addGauge}
            </Button>
          </div>
        </div>
      </div>
    );

  const list = (
    <>
      {/*
       * ⚠ **밀림 조건은 받아 온 것만 덮는다.** 서버가 목록을 잘랐는데 화면에서 거르면,
       * 잘려 나간 쪽의 밀린 계측기가 없는 것처럼 보인다 — 그 사실을 밝힌다.
       */}
      {appliedFilters.overdueOnly && isTruncated && (
        <AlertBanner variant="warning">{t.overdueOnLoadedOnly}</AlertBanner>
      )}
      {appliedFilters.usage === 'inactive' && isTruncated && (
        <AlertBanner variant="warning">{t.inactiveOnLoadedOnly}</AlertBanner>
      )}

      {listSlot()}
    </>
  );

  /*
   * 위 줄 라벨 건수 — 다른 축의 고른 값은 걸고 센다(사용 라벨은 검교정 밀림을, 밀림 라벨은 사용 여부를 따른다).
   * 0건 라벨은 걸려 있지 않으면 감춘다(공정 관리 · 단말 관리와 같다).
   */
  const usageMatches = (gauge: Equipment, usage: GaugeUsageFilter): boolean =>
    usage === 'all' || (usage === 'active') === gauge.isActive;
  const usageCount = (usage: GaugeUsageFilter): number | undefined =>
    countItems?.filter(
      (gauge) =>
        usageMatches(gauge, usage) && (!appliedFilters.overdueOnly || isOverdue(gauge, today)),
    ).length;
  const overdueCount = countItems?.filter(
    (gauge) => usageMatches(gauge, appliedFilters.usage) && isOverdue(gauge, today),
  ).length;
  const chipText = (label: string, count: number | undefined): string =>
    count === undefined ? label : messages.common.inspectionHub.count(label, count);

  const toolbar = (
    <>
      {(appliedFilters.overdueOnly || overdueCount !== 0) && (
        <div className="inspection-hub-counts" role="group" aria-label={t.filters.calibrationLabel}>
          <Chip
            variant="filter"
            size="sm"
            selected={appliedFilters.overdueOnly}
            aria-pressed={appliedFilters.overdueOnly}
            onSelectedChange={(selected) =>
              onApplyFilters({ ...appliedFilters, overdueOnly: selected })
            }
          >
            {chipText(t.filters.chipOverdue, overdueCount)}
          </Chip>
        </div>
      )}
      <div className="inspection-hub-counts" role="group" aria-label={t.filters.usageLabel}>
        {USAGE_CHIPS.map((chip) => {
          const isSelected = appliedFilters.usage === chip.value;
          const count = usageCount(chip.value);
          if (count === 0 && !isSelected) return null;
          return (
            <Chip
              key={chip.value}
              variant="filter"
              size="sm"
              selected={isSelected}
              aria-pressed={isSelected}
              onSelectedChange={() =>
                onApplyFilters({ ...appliedFilters, usage: isSelected ? 'all' : chip.value })
              }
            >
              {chipText(chip.label, count)}
            </Chip>
          );
        })}
      </div>
    </>
  );

  /* 서버 건수는 화면이 거르기 전 수라, 화면이 거를 때는 보이는 줄 수로 센다(잘렸으면 위 안내가 따로 알린다). */
  const isScreenFiltered = appliedFilters.overdueOnly || appliedFilters.usage === 'inactive';

  return {
    toolbar,
    filter,
    list,
    visibleCount: isScreenFiltered && !isLoading ? visible.length : undefined,
  };
};
