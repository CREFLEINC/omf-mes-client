import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { UsageChip } from '../../patterns/usage-chip';
import type { CodeOption } from './code-options';
import { SelectField } from './select-field';
import type { EquipmentInspectionItem, InspectionItemFilters } from './types';
import { BoardTable } from '../../patterns/board-table';
import { OneLine } from '../../patterns/po-board';
import { PAGE_SIZES, PageNav, type PageNavMeta } from '../../patterns/page-nav';

const t = messages.equipmentMaster.inspectionItem;

export interface InspectionItemPaneProps {
  items: EquipmentInspectionItem[];
  isLoading: boolean;
  appliedFilters: InspectionItemFilters;
  onApplyFilters: (next: InspectionItemFilters) => void;
  typeOptions: CodeOption[];
  methodOptions: CodeOption[];
  /** 지금 고른 항목 — 오른쪽 상세가 그 항목을 보인다. */
  selectedId: number | null;
  onSelect: (item: EquipmentInspectionItem) => void;
  /** 고른 줄을 다시 누르면 고르기를 푼다. */
  onUnselect: () => void;
  /** 서버가 준 쪽 정보 — 받기 전 · 실패면 `null`. */
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  onChangePageSize: (size: number) => void;
  loadError: ReactNode;
}

/** 조건에 값이 하나라도 걸려 있는가 — 빈 상태 문구를 가르는 기준이다. */
const hasAnyFilter = (filters: InspectionItemFilters): boolean =>
  filters.q !== '' || filters.inspectionTypeCode !== '' || filters.includeInactive;

/**
 * 점검 항목 **마스터** 목록.
 *
 * ⭐ **여기가 만드는 자리다**(설계 회신 `omf-mes#220` · 스펙 §5-1-1). 부여 창은 이 목록에서
 * **고르기만** 한다 — 창 안에 창을 만들지 않는다(공유계약 B-6 의 화면 판).
 *
 * ⭐ **부여 창이 쓰는 목록과 다르다.** 그쪽은 「고를 것」이라 살아 있는 것만 받지만, 여기는
 * 마스터라 **끈 것도 보여야 한다** — 다시 켜는 길이 여기뿐이다(B-4).
 *
 * 조회 줄과 목록을 따로 돌려준다 — 통일 배치(#350)에서 조회 줄은 조회 조건 상자에, 표는 목록 상자에 선다.
 */
export const useInspectionItemPane = ({
  items,
  isLoading,
  appliedFilters,
  onApplyFilters,
  typeOptions,
  methodOptions,
  selectedId,
  onSelect,
  onUnselect,
  pageMeta,
  onChangePage,
  onChangePageSize,
  loadError,
}: InspectionItemPaneProps): { filter: ReactNode; list: ReactNode } => {
  /* 편집은 모아서 적용하고 해제는 즉시 — 형제 목록들과 같은 방아쇠 규약이다. */
  const [draft, setDraft] = useState<InspectionItemFilters>(appliedFilters);

  const applyDraft = (patch: Partial<InspectionItemFilters> = {}): void => {
    const next = { ...draft, ...patch };

    setDraft(next);
    onApplyFilters(next);
  };

  /** 코드값의 이름. ⛔ 모르면 지어내지 않고 코드를 그대로 쓴다(G-9). */
  const labelOf = (options: CodeOption[], code: string): string =>
    options.find((option) => option.value === code)?.label ?? code;

  const columns: Column<EquipmentInspectionItem>[] = [
    {
      key: 'itemCode',
      header: t.fields.itemCode,
      width: '128px',
      /* 고르는 단추 자리 — 코드는 굵게(품목 탭과 같다). 수정은 고른 항목의 상세 [수정]이 연다. */
      render: (row) => <span className="bom-tree-code">{row.itemCode}</span>,
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      render: (row) => <OneLine text={row.itemName} />,
    },
    {
      key: 'inspectionTypeCode',
      header: t.fields.inspectionType,
      align: 'center',
      width: '104px',
      render: (row) => labelOf(typeOptions, row.inspectionTypeCode),
    },
    {
      key: 'judgmentMethodCode',
      header: t.fields.judgmentMethod,
      align: 'center',
      width: '104px',
      render: (row) => labelOf(methodOptions, row.judgmentMethodCode),
    },
    {
      key: 'requiredFlag',
      header: t.fields.requiredFlag,
      align: 'center',
      width: '84px',
      render: (row) => (row.requiredFlag ? t.values.requiredYes : t.values.requiredNo),
    },
    {
      key: 'sequenceNo',
      header: t.fields.sequenceNo,
      align: 'end',
      width: '92px',
      render: (row) => String(row.sequenceNo),
    },
    {
      key: 'isActive',
      header: t.fields.isActive,
      align: 'center',
      width: '84px',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
  ];

  const emptySlot = hasAnyFilter(appliedFilters) ? (
    <EmptyState size="sm" live title={t.noMatchTitle} description={t.noMatchDescription} />
  ) : (
    <EmptyState size="sm" live title={t.emptyTitle} description={t.emptyDescription} />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={4} />
        </div>
      );
    }

    return (
      <>
        <BoardTable
          label={t.paneTitle}
          widthKey="omf-mes:equipment-master:columns:inspection-items"
          minWidth="36rem"
          columns={columns}
          rows={items}
          getRowId={(row) => String(row.equipmentInspectionItemId)}
          pick={{
            columnKey: 'itemCode',
            label: (row) => t.pickLabel(row.itemCode, row.itemName),
            currentId: selectedId === null ? null : String(selectedId),
            onPick: onSelect,
            onUnpick: onUnselect,
          }}
          empty={emptySlot}
        />
        {pageMeta !== null && (
          <PageNav
            meta={pageMeta}
            onChangePage={onChangePage}
            sizes={PAGE_SIZES}
            onChangeSize={onChangePageSize}
          />
        )}
      </>
    );
  };

  const filter = (
    <div className="filter-bar">
      <SearchInput
        label={t.searchLabel}
        placeholder={t.searchPlaceholder}
        value={draft.q}
        onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
        onSearch={(value) => applyDraft({ q: value })}
        clearLabel={messages.common.clear}
      />
      <SelectField
        label={t.fields.inspectionType}
        options={[{ value: '', label: t.typeAll }, ...typeOptions]}
        value={draft.inspectionTypeCode}
        onChange={(value) => applyDraft({ inspectionTypeCode: value })}
      />
      {/* 해제 축이라 변경 즉시 적용한다. */}
      <div className="field-cell field-cell-unlabeled">
        <Checkbox
          checked={draft.includeInactive}
          onChange={(event) => applyDraft({ includeInactive: event.target.checked })}
        >
          {messages.common.includeInactive}
        </Checkbox>
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button onClick={() => applyDraft()}>{messages.common.search}</Button>
        </div>
      </div>
    </div>
  );

  return { filter, list: listSlot() };
};
