import { type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import {
  levelLabel,
  resolutionSummary,
  stepNote,
  type WorkCalendarEffectiveResponse,
  type WorkCalendarResolutionStep,
} from './effective-resolution';
import { SelectField } from './select-field';
import type { TargetOption } from './queries';

const t = messages.workCalendar.effective;

export interface EffectivePaneProps {
  equipmentId: string;
  onChangeEquipment: (equipmentId: string) => void;
  options: TargetOption[];
  effective: WorkCalendarEffectiveResponse | null;
  isLoading: boolean;
  loadError: ReactNode;
}

export const EffectivePane = ({
  equipmentId,
  onChangeEquipment,
  options,
  effective,
  isLoading,
  loadError,
}: EffectivePaneProps) => {
  const columns: Column<WorkCalendarResolutionStep>[] = [
    {
      key: 'levelCode',
      header: t.pathTitle,
      align: 'center',
      width: '160px',
      render: (row) => levelLabel(row.levelCode),
    },
    { key: 'targetName', header: t.stepTarget, align: 'center' },
    {
      key: 'hasApplication',
      header: '',
      align: 'center',
      width: '140px',
      render: stepNote,
    },
  ];

  const resultSlot = (): ReactNode => {
    if (equipmentId === '') {
      return <EmptyState size="sm" live title={t.title} description={t.pickEquipment} />;
    }

    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading || effective === null) {
      return (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <>
        <p>{resolutionSummary(effective, levelLabel)}</p>
        <Table
          density="compact"
          caption={<span className="work-calendar-table-caption">{t.pathTitle}</span>}
          columns={columns}
          rows={[...effective.steps]}
          getRowId={(step) => `${step.levelCode}-${String(step.targetId)}`}
        />
      </>
    );
  };

  return (
    <section className="pane work-calendar-pane" aria-label={t.title}>
      <h2 className="pane-title info-label">
        {t.title}
        <InfoTip text={t.pathNote} />
      </h2>
      <div className="filter-bar work-calendar-effective-filter">
        <SelectField
          label={t.equipment}
          options={options}
          value={equipmentId}
          onChange={onChangeEquipment}
          placeholder={t.equipmentPlaceholder}
        />
      </div>

      {resultSlot()}
    </section>
  );
};
