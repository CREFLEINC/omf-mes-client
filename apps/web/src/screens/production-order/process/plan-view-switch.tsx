import { messages } from '@omf-mes/i18n';
import { Segmented } from '../../../patterns/segmented';
const t = messages.erpWorkOrderFlow.process.plan.workspace;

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
