import { messages } from '@omf-mes/i18n';
import { Segmented } from '../../../patterns/segmented';
const t = messages.erpWorkOrderFlow.process.plan.workspace;

/**
 * 보기 전환 [주간 편성 | 계획 목록] — 옆의 배치 전환 [좌우 배치 | 상하 배치]와 같은 공용 붙임 단추(사용자 결정 2026-12-02
 * 「A」 · W/O 진행현황 보기 전환과 같은 모양).
 */
export const PlanViewSwitch = ({
  value,
  onChange,
  layoutToolsId,
}: {
  value: string;
  layoutToolsId?: string;
  onChange: (value: string) => void;
}) => (
  <div className="erp-wo-plan-view-switch">
    <Segmented
      label={t.views}
      iconOnly
      options={[
        { value: 'week', label: t.week, icon: 'calendar_month' },
        { value: 'grid', label: t.grid, icon: 'view_list' },
      ]}
      value={value}
      onChange={onChange}
    />
    {layoutToolsId && <div id={layoutToolsId} className="erp-wo-plan-layout-slot" />}
  </div>
);
