import { messages } from '@omf-mes/i18n';

import { Segmented, type SegmentedOption } from '../../patterns/segmented';
import type { ProgressView } from './filters';

const t = messages.workOrderProgress.view;

export interface ViewToggleProps {
  view: ProgressView;
  onChange: (view: ProgressView) => void;
}

const VIEWS: readonly SegmentedOption<ProgressView>[] = [
  { value: 'table', label: t.table, icon: 'table_rows' },
  { value: 'timeline', label: t.timeline, icon: 'view_timeline' },
];

export const ViewToggle = ({ view, onChange }: ViewToggleProps) => (
  <div className="work-order-progress-view-switch">
    <Segmented label={t.label} options={VIEWS} value={view} onChange={onChange} />
  </div>
);
