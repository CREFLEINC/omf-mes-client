import {
  AlertBanner,
  Button,
  Checkbox,
  type Column,
  EmptyState,
  SearchInput,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import {
  FilterMoreButton,
  HiddenFilterChips,
  type HiddenFilterChip,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';

import { UsageChip } from '../../patterns/usage-chip';
import { type CodeOption, defaultEquipmentFilters, statusLabel } from './code-options';
import { SelectField } from './select-field';
import type { Equipment, EquipmentFilters } from './types';
import { useColumnWidths } from '../../patterns/column-resize';

export interface EquipmentListPaneProps {
  items: Equipment[];
  isLoading: boolean;
  /** 적용된 조건 — 조건 칩의 렌더 기준 */
  appliedFilters: EquipmentFilters;
  onApplyFilters: (next: EquipmentFilters) => void;
  /** 자산 상태 선택지. 비어 있으면 코드가 그대로 보인다 — 시드가 아직 없을 수 있다 */
  statusOptions: CodeOption[];
  /** 등록 폼을 여는 주 액션 */
  onAdd: () => void;
  /** 설비 하나를 편집한다 — 수명주기 액션도 그 창 안에 있다 */
  onEdit: (equipment: Equipment) => void;
  /** 그 설비의 점검 항목 창을 연다. 설비 상세와 «다른» 자원이라 따로 연다 */
  onOpenInspection: (equipment: Equipment) => void;
  /** 고를 수 있는 설비 유형. 서버의 코드값 그룹에서 온다 */
  typeOptions: CodeOption[];
  /** 공장의 생산라인 — 조건 선택지와 표의 생산라인 열 이름에 쓴다 */
  lineOptions: CodeOption[];
  /**
   * 조회 실패 표시. null이 아니면 표·빈 상태 대신 이것을 낸다 —
   * 실패를 「등록된 설비가 없습니다」로 보이면 사실과 다른 안내가 된다.
   */
  loadError: ReactNode;
}

const t = messages.equipmentMaster;

/** 「조건 더보기」에 접힌 체크칸 — 걸려 있으면 칩으로 알린다. */
type HiddenFlag = 'includeInactive' | 'includeDisposed';

const hasAnyFilter = (filters: EquipmentFilters): boolean =>
  filters.q !== '' ||
  filters.equipmentTypeCode !== '' ||
  filters.productionLineId !== '' ||
  filters.includeInactive ||
  filters.includeDisposed;

/**
 * 「조회」를 눌러야 나가는 조건. **체크칸 둘은 여기 없다** — 그것들은 바꾸는 즉시 나간다.
 *
 * ⛔ **한 벌을 나눠 갖지 않는다.** 초안이 즉시 적용되는 조건까지 품으면 두 축이 서로를 되돌린다 —
 * 검색칸에 낱말을 넣은 뒤 체크칸을 켜면 되맞춤 효과가 돌면서 **아직 적용하지 않은 낱말이
 * 지워졌다**(client#316). 반대 방향으로 무너진 사례가 W-05-11 이다(client#314).
 */
interface DraftFilters {
  q: string;
  equipmentTypeCode: string;
  productionLineId: string;
}

const draftOf = (filters: EquipmentFilters): DraftFilters => ({
  q: filters.q,
  equipmentTypeCode: filters.equipmentTypeCode,
  productionLineId: filters.productionLineId,
});

/**
 * 설비 목록 — 생산라인 관리의 「설비」 탭(사용자 결정 2026-11-30).
 *
 * 생산라인을 고르지 않아도 공장의 설비 전부를 보고 바로 등록한다. 생산라인은 조건 하나로 좁힌다.
 * 조회 줄과 목록을 따로 돌려준다 — 통일 배치(#350)에서 조회 줄은 조회 조건 상자에, 표는 목록 상자에 선다.
 */
export const useEquipmentListPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  statusOptions,
  onAdd,
  onEdit,
  onOpenInspection,
  typeOptions,
  lineOptions,
  loadError,
}: EquipmentListPaneProps): { filter: ReactNode; list: ReactNode } => {
  const more = useFilterMore();
  // 트리거 모델: 편집은 모아서 적용, 해제는 즉시.
  const [draft, setDraft] = useState<DraftFilters>(draftOf(appliedFilters));
  const {
    q: appliedQ,
    equipmentTypeCode: appliedType,
    productionLineId: appliedLine,
  } = appliedFilters;

  /* 밖에서 조건이 되돌려지면(초기화·칩 제거) 초안도 그것을 따라간다. */
  useEffect(() => {
    setDraft({ q: appliedQ, equipmentTypeCode: appliedType, productionLineId: appliedLine });
  }, [appliedQ, appliedType, appliedLine]);

  /** 초안을 지금 적용된 조건 «위에» 얹는다 — 즉시 적용된 체크칸을 건드리지 않는다. */
  const applyDraft = (overrides: Partial<DraftFilters> = {}): void => {
    onApplyFilters({ ...appliedFilters, ...draft, ...overrides });
  };

  /*
   * ⛔ **초안을 손으로 거둔다 — 위 효과에 맡기지 않는다.**
   * 효과는 «적용된 값이 달라졌을 때»만 돈다. 적용된 검색어가 이미 비어 있는데 칸에만 낱말이
   * 남아 있으면 달라지는 값이 없어 효과가 돌지 않고, 그 상태로 「조회」를 누르면 초기화한
   * 줄 알았던 조건이 되살아난다(client#316).
   */
  const resetAll = (): void => {
    setDraft(draftOf(defaultEquipmentFilters));
    onApplyFilters(defaultEquipmentFilters);
  };

  /** ⛔ 이름을 모르는 코드는 지어내지 않고 그대로 쓴다(G-9) — 시드가 아직 없을 수 있다. */
  const typeLabelOf = (code: string): string =>
    typeOptions.find((option) => option.value === code)?.label ?? code;

  /** 소속이 없으면 「소속 없음」, 이름을 못 찾으면 번호 대신 빈 표시를 둔다(G-9). */
  const lineLabelOf = (lineId: number | null | undefined): string => {
    if (lineId === null || lineId === undefined) return t.equipmentForm.groupNone;
    return lineOptions.find((option) => option.value === String(lineId))?.label ?? '—';
  };

  /*
   * 접힌 칸(체크칸 둘)에 걸린 조건만 칩으로 — 보이는 칸(검색 · 유형)의 값은 칸이 말한다(C-6).
   * 체크칸은 즉시 적용이라 × 도 곧바로 나간다.
   */
  const hiddenChips: HiddenFilterChip<HiddenFlag>[] = [
    ...(appliedFilters.includeInactive
      ? [
          {
            key: 'includeInactive' as const,
            label: messages.common.includeInactive,
            removeLabel: t.equipmentFilters.chipRemoveIncludeInactive,
          },
        ]
      : []),
    ...(appliedFilters.includeDisposed
      ? [
          {
            key: 'includeDisposed' as const,
            label: t.equipmentFilters.includeDisposed,
            removeLabel: t.equipmentFilters.chipRemoveIncludeDisposed,
          },
        ]
      : []),
  ];

  /* 「초기화」는 편집 중이거나 적용된 조건이 처음 값과 다를 때만 보인다. */
  const isChanged = hasChangedFilters(
    defaultEquipmentFilters,
    { ...appliedFilters, ...draft },
    appliedFilters,
  );

  const columns: Column<Equipment>[] = [
    {
      key: 'equipmentCode',
      header: t.fields.equipmentCode,
      render: (row) => (
        <button type="button" className="link-cell" onClick={() => onEdit(row)}>
          {row.equipmentCode}
        </button>
      ),
    },
    { key: 'equipmentName', header: t.fields.equipmentName },
    {
      key: 'equipmentTypeCode',
      header: t.fields.equipmentType,
      align: 'center',
      render: (row) => typeLabelOf(row.equipmentTypeCode),
    },
    {
      key: 'productionLineId',
      header: t.fields.line,
      render: (row) => lineLabelOf(row.productionLineId),
    },
    {
      /*
       * ⛔ 상태는 «조건»이 아니라 열이다 — 이 화면은 마스터라 폐기된 자산도 보여야 한다.
       * 값 목록이 아직 없어(omf-mes#185) 서버가 준 코드를 그대로 보인다.
       */
      key: 'statusCode',
      header: t.fields.status,
      align: 'center',
      render: (row) => statusLabel(row.statusCode, statusOptions),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      align: 'center',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
    {
      key: 'inspection',
      header: t.inspection.equipmentPaneTitle,
      align: 'center',
      width: '132px',
      /*
       * ⭐ **설비마다 다른 자원이다** — 설비 상세와 부여가 다른 경로를 쓰고 잠금 토큰도
       * 따로다. 그래서 설비 창 «안»에 넣지 않고 줄에서 바로 연다: 한 창에서 두 자원을
       * 저장하면 어느 쪽이 충돌했는지 사용자가 알 수 없다.
       */
      render: (row) => (
        <Button
          variant="outlined"
          size="sm"
          onClick={() => onOpenInspection(row)}
          aria-label={t.inspection.equipmentOpenLabel(row.equipmentCode)}
        >
          {t.inspection.equipmentEditAction}
        </Button>
      ),
    },
  ];
  /* 머리칸 오른쪽 끝을 끌어 열 폭을 바꾼다 — 표마다 브라우저에 남는다(사용자 지시 2026-11-30). */
  const resizable = useColumnWidths('omf-mes:equipment-master:columns:equipments', columns);

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.equipmentNoMatchTitle}
      description={t.empty.equipmentNoMatchDescription}
      action={
        <Button variant="outlined" onClick={resetAll}>
          {messages.common.reset}
        </Button>
      }
    />
  ) : (
    <EmptyState
      size="sm"
      live
      title={t.empty.equipmentNoneTitle}
      description={t.empty.equipmentNoneDescription}
      action={<Button onClick={onAdd}>{t.actions.addEquipment}</Button>}
    />
  );

  /** 조회 실패 → 로딩 → 표 순서로 하나만 낸다. */
  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.equipments}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div
        className="equipment-master-table equipment-master-equipment-table"
        style={resizable.style}
      >
        <Table
          density="compact"
          caption={<span className="equipment-master-table-caption">{t.panes.equipmentList}</span>}
          columns={resizable.columns}
          rows={items}
          getRowId={(row) => String(row.equipmentId)}
          empty={emptySlot}
        />
      </div>
    );
  };

  /* 결과가 없어도 조회 줄은 감추지 않는다 — 조건을 고칠 수단이 사라지면 안 된다. */
  const filter = (
    <>
      <div className="filter-bar">
        <SearchInput
          label={t.equipmentFilters.searchLabel}
          placeholder={t.equipmentFilters.searchPlaceholder}
          value={draft.q}
          onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
          onSearch={(value) => applyDraft({ q: value })}
          clearLabel={messages.common.clear}
        />
        <SelectField
          label={t.fields.equipmentType}
          options={[{ value: '', label: t.equipmentFilters.typeAll }, ...typeOptions]}
          value={draft.equipmentTypeCode}
          onChange={(value) => setDraft((prev) => ({ ...prev, equipmentTypeCode: value }))}
        />
        <SelectField
          label={t.fields.line}
          options={[{ value: '', label: t.equipmentFilters.lineAll }, ...lineOptions]}
          value={draft.productionLineId}
          onChange={(value) => setDraft((prev) => ({ ...prev, productionLineId: value }))}
        />
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
            {isChanged && (
              <Button variant="outlined" onClick={resetAll}>
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
            <span className="inspection-standard-filter-divider" aria-hidden />
            {/* 등록 단추는 빨간 바탕 — [생산라인 추가] · [점검 항목 추가]와 같은 모양. */}
            <Button onClick={onAdd}>{t.actions.addEquipment}</Button>
          </div>
        </div>
      </div>

      {/*
       * **보이는 조건은 셋이다**(C-6) — 검색 · 설비 유형 · 생산라인. 체크칸 둘은 「조건 더보기」에 접는다.
       * `hidden` 은 감싸는 상자에 둔다 — `.filter-bar` 의 display 가 속성을 덮는다.
       */}
      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar equipment-master-filter-more">
          <div className="equipment-master-filter-checks">
            {/* 해제 축이라 변경 즉시 적용한다. */}
            <Checkbox
              checked={appliedFilters.includeInactive}
              onChange={(event) =>
                onApplyFilters({ ...appliedFilters, includeInactive: event.target.checked })
              }
            >
              {messages.common.includeInactive}
            </Checkbox>
            {/*
             * ⭐ 사용 여부와 «다른 축» 이다. 기본은 운용 중인 것만 부르되, 마스터는 폐기된 자산도
             * 볼 수 있어야 한다 — 감추기만 하면 폐기 처리의 결과를 아무 데서도 확인할 수 없다.
             */}
            <Checkbox
              checked={appliedFilters.includeDisposed}
              onChange={(event) =>
                onApplyFilters({ ...appliedFilters, includeDisposed: event.target.checked })
              }
            >
              {t.equipmentFilters.includeDisposed}
            </Checkbox>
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

  return { filter, list: listSlot() };
};

/** 조회 줄과 목록을 한 상자에 함께 그린다 — 목록 부품을 따로 시험할 때 쓴다. */
export const EquipmentListPane = (props: EquipmentListPaneProps) => {
  const { filter, list } = useEquipmentListPane(props);

  return (
    <section className="pane equipment-master-pane" aria-label={t.panes.equipmentList}>
      {filter}
      {list}
    </section>
  );
};
