import {
  AlertBanner,
  Button,
  type Column,
  EmptyState,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import { ManagedTable } from '../../patterns/managed-table';
import { type MasterDataPlant, plantSelectOf } from '../../patterns/master-data-plant';
import { CalibrationBadge } from './calibration-badge';
import { judgeCalibration } from './calibration-status';
import { type CodeOption, codeLabel, defaultGaugeFilters } from './code-options';
import { SelectField } from './select-field';
import { StateChip, gaugeStateOf } from './status-chip';
import type { Equipment, GaugeFilters, GaugeStatusFilter } from './types';

export interface GaugeListPaneProps {
  items: Equipment[];
  isLoading: boolean;
  appliedFilters: GaugeFilters;
  onApplyFilters: (next: GaugeFilters) => void;
  plantOptions: CodeOption[];
  /** 사용자 데이터 범위의 공장 — 고를 공장이 하나뿐이면 칸을 감춘다 */
  plant: MasterDataPlant;
  /** 오늘. **인자로 받는다** — 화면이 시각을 읽으면 시험이 날짜에 흔들린다 */
  today: string;
  /** 고를 수 있는 계측기 유형. 서버의 코드값 목록에서 온다 */
  typeOptions: CodeOption[];
  /** 유형 목록의 한계(잘림·실패) 안내. 없으면 붙이지 않는다 */
  typeOptionsNote?: string;
  /** 서버가 목록을 잘랐는가 — 밀림 조건이 무엇을 덮는지가 달라진다 */
  isTruncated: boolean;
  /** 고른 계측기. 없으면 `null` */
  selectedId: number | null;
  /** 줄을 누르면 고른다 — 고른 줄을 다시 누르면 `null` 로 푼다 */
  onSelect: (equipmentId: number | null) => void;
  loadError: ReactNode;
}

const t = messages.gaugeMaster;

/**
 * 「조회」를 눌러야 나가는 조건. **상태 · 검교정 칸은 여기 없다** — 바꾸는 즉시 나간다.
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

/** 상태 칸 — 「사용」이 처음 값(사용 중인 것만). 운용상태 · 사용 여부를 한 칸으로(2026-12-09 안 B). */
const STATUS_OPTIONS: readonly { value: GaugeStatusFilter; label: string }[] = [
  { value: 'active', label: t.state.active },
  { value: 'inactive', label: t.state.inactive },
  { value: 'disposed', label: t.state.disposed },
  { value: 'all', label: t.filters.statusAll },
];

/** 검교정 칸 — 「기한 지남」은 만료와 이력 없음을 함께 잡는다. */
const CALIBRATION_OPTIONS: readonly CodeOption[] = [
  { value: 'all', label: t.filters.calibrationAll },
  { value: 'overdue', label: t.filters.calibrationOverdue },
];

const hasAnyFilter = (filters: GaugeFilters): boolean =>
  filters.q !== '' ||
  filters.plantId !== '' ||
  filters.equipmentTypeCode !== '' ||
  filters.overdueOnly ||
  filters.status !== 'active';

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
  today,
  typeOptions,
  typeOptionsNote,
  isTruncated,
  selectedId,
  onSelect,
  loadError,
}: GaugeListPaneProps): {
  filter: ReactNode;
  list: ReactNode;
  /** 목록 제목 건수 — 화면이 거르는 조건(검교정 밀림 · 미사용)이 걸리면 보이는 줄 수, 아니면 `undefined` */
  visibleCount: number | undefined;
} => {
  // 트리거 모델: 편집은 모아서 적용, 상태 · 검교정 칸은 즉시.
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

  /* 「사용 중지」만 보기도 화면이 거른다 — 서버에는 「사용 중지 포함」만 있다. */
  const visible = items.filter(
    (gauge) =>
      (!appliedFilters.overdueOnly || isOverdue(gauge, today)) &&
      (appliedFilters.status !== 'inactive' || gaugeStateOf(gauge) === 'inactive'),
  );

  /* 코드 · 이름은 왼쪽, 유형 · 상태 · 단추 칸은 가운데(표 정렬 규칙 2026-12-05). 공장은
 사용자 데이터 범위로 정해져 열로 두지 않는다. */
  const columns: Column<Equipment>[] = [
    {
      key: 'equipmentCode',
      header: t.fields.gaugeCode,
      width: '100px',
      /* 줄 아무 곳이나 눌러 고른다(#369 사용자 지시). 고른 줄 표시는 이 칸의 `data-selected` 로 건다. */
      render: (row) => (
        <span data-selected={row.equipmentId === selectedId ? 'true' : undefined}>
          {row.equipmentCode}
        </span>
      ),
    },
    { key: 'equipmentName', header: t.fields.gaugeName, width: '180px' },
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
      render: (row) => <StateChip gauge={row} />,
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
        storageKey="omf-mes:gauge-master:columns:v3"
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
       * 차례: 공장 · 계측기 유형 · 계측기 검색 · 상태 · 검교정, 단추 묶음은 줄 오른쪽 끝(#369 사용자 지시).
       * 상태 · 검교정은 고르면 바로 조회한다 — 사용 여부 · 폐기 포함 · 검교정 밀림만 세 칸을 두 칸으로 합쳤다(2026-12-09 안 B).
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
        <SelectField
          label={t.filters.statusLabel}
          options={STATUS_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
          value={appliedFilters.status}
          onChange={(value) =>
            onApplyFilters({ ...appliedFilters, status: value as GaugeStatusFilter })
          }
        />
        <SelectField
          label={t.filters.calibrationLabel}
          options={[...CALIBRATION_OPTIONS]}
          value={appliedFilters.overdueOnly ? 'overdue' : 'all'}
          onChange={(value) =>
            onApplyFilters({ ...appliedFilters, overdueOnly: value === 'overdue' })
          }
        />
        <div className="field-cell field-cell-unlabeled gauge-master-filter-actions">
          <div className="filter-actions">
            <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
            {isChanged && (
              <Button variant="outlined" onClick={resetAll}>
                {messages.common.reset}
              </Button>
            )}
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
      {appliedFilters.status === 'inactive' && isTruncated && (
        <AlertBanner variant="warning">{t.inactiveOnLoadedOnly}</AlertBanner>
      )}

      {listSlot()}
    </>
  );

  /* 서버 건수는 화면이 거르기 전 수라, 화면이 거를 때는 보이는 줄 수로 센다(잘렸으면 위 안내가 따로 알린다). */
  const isScreenFiltered = appliedFilters.overdueOnly || appliedFilters.status === 'inactive';

  return {
    filter,
    list,
    visibleCount: isScreenFiltered && !isLoading ? visible.length : undefined,
  };
};
