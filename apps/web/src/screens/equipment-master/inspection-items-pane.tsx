import { AlertBanner, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { ListAddButton } from '../../patterns/po-board';
import { UsageChip } from '../../patterns/usage-chip';
import { cycleText } from './inspection-assignment';
import type { InspectionItemAssignment } from './types';
import { useColumnWidths } from '../../patterns/column-resize';

const t = messages.equipmentMaster.inspection;

export interface InspectionItemsPaneProps {
  assignments: InspectionItemAssignment[];
  isLoading: boolean;
  /** 주기 단위 코드 → 이름. 모르는 코드는 담기지 않는다 */
  cycleLabels: ReadonlyMap<string, string>;
  /** 점검 유형 코드 → 이름. 모르는 코드는 담기지 않는다 */
  typeLabels: ReadonlyMap<string, string>;
  /** 부여를 고칠 수 있는가. 못 하면 감추지 않고 사유와 함께 잠근다(G-2) */
  canEdit: boolean;
  editDisabledReason?: string;
  /** 단추 옆 한 줄 — 설비 상세에서는 지금 도는 항목이 어디서 왔는지(적용 근거). */
  note?: string;
  /** 빈 표의 설명 — 설비 상세는 생산라인과 말이 다르다. */
  emptyDescription?: string;
  onEdit: () => void;
  loadError: ReactNode;
}

/**
 * 이 그룹에 부여된 점검 항목.
 *
 * ⭐ **마스터가 아니라 부여를 보인다**(공유계약 B-6) — 항목이 «무엇인가»가 아니라 「이 그룹이
 * 그 항목을 **얼마 만에** 도는가」다. 그래서 주기 열이 있고 판정 방식·상하한 열은 없다.
 */
export const InspectionItemsPane = ({
  assignments,
  isLoading,
  cycleLabels,
  typeLabels,
  canEdit,
  editDisabledReason,
  note,
  emptyDescription = t.emptyDescription,
  onEdit,
  loadError,
}: InspectionItemsPaneProps) => {
  const columns: Column<InspectionItemAssignment>[] = [
    { key: 'itemCode', header: t.fields.itemCode, width: '132px' },
    { key: 'itemName', header: t.fields.itemName },
    {
      key: 'inspectionTypeCode',
      header: t.fields.inspectionType,
      align: 'center',
      width: '108px',
      /* ⛔ 이름을 모르면 코드를 그대로 쓴다 — 지어내지 않는다(G-9). */
      render: (row) => typeLabels.get(row.inspectionTypeCode) ?? row.inspectionTypeCode,
    },
    {
      key: 'cycle',
      header: t.fields.cycle,
      align: 'center',
      width: '116px',
      render: (row) => cycleText(row, cycleLabels),
    },
    {
      key: 'isActive',
      header: t.fields.activation,
      align: 'center',
      width: '84px',
      render: (row) => <UsageChip isActive={row.isActive} />,
    },
  ];
  /* 머리칸 오른쪽 끝을 끌어 열 폭을 바꾼다 — 표마다 브라우저에 남는다(사용자 지시 2026-11-30). */
  const resizable = useColumnWidths(
    'omf-mes:equipment-master:columns:inspection-assignments',
    columns,
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div
        className="equipment-master-table equipment-master-inspection-table"
        style={resizable.style}
      >
        <Table
          density="compact"
          caption={<span className="equipment-master-table-caption">{t.paneTitle}</span>}
          columns={resizable.columns}
          rows={assignments}
          getRowId={(row) => String(row.equipmentInspectionItemId)}
          empty={<EmptyState size="sm" live title={t.emptyTitle} description={emptyDescription} />}
        />
      </div>
    );
  };

  return (
    /* ⛔ `.pane` 을 두르지 않는다 — 탭 내용은 이미 페인 «안»이라 상자가 겹쳐 보인다. */
    <section className="equipment-master-tab-content" aria-label={t.paneTitle}>
      {/* 「점검 항목」 제목과 ⓘ 는 뺐다 — 탭 이름이 이미 말한다(사용자 지시 2026-12-06). */}
      <div className="equipment-master-subsection-actions">
        <div className="filter-actions">
          {/* 목록 「+ 생산라인」과 같은 모양 「+ 점검 항목」(사용자 지시 2026-12-06). */}
          <ListAddButton label={t.editAction} onClick={onEdit} disabled={!canEdit} />
        </div>
        {/* ⛔ 감추지 않고 사유를 말한다(G-2) — 왜 못 누르는지 모르면 사용자는 헤맨다. */}
        {!canEdit && editDisabledReason !== undefined && (
          <span className="field-note">{editDisabledReason}</span>
        )}
        {note !== undefined && <span className="field-note">{note}</span>}
      </div>

      {listSlot()}
    </section>
  );
};

export const InspectionLoadBanner = ({ message }: { message: string }) => (
  <AlertBanner variant="error">{message}</AlertBanner>
);
