import { Button, EmptyState, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { type LookupSource, lookupDisplayLabel } from '../../patterns/lookup-display';
import type { ActionAvailability } from './asset-actions';
import { CalibrationBadge } from './calibration-badge';
import { judgeCalibration } from './calibration-status';
import { type CodeOption, codeLabel } from './code-options';
import { StateChip } from './status-chip';
import type { Equipment } from './types';

const t = messages.gaugeMaster;

const orNotRecorded = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? t.fields.notRecorded : value;

export interface GaugeDetailPaneProps {
  hasSelection: boolean;
  gauge: Equipment | null;
  isError: boolean;
  loadError: ReactNode;
  today: string;
  typeOptions: CodeOption[];
  cycleOptions: CodeOption[];
  uomSource: LookupSource;
  history: ReactNode;
  edit: ActionAvailability;
  deactivate: ActionAvailability;
  dispose: ActionAvailability;
  isRetiring: boolean;
  onEdit: () => void;
  onDeactivate: () => void;
  onDispose: () => void;
}

export const GaugeDetailPane = ({
  hasSelection,
  gauge,
  isError,
  loadError,
  today,
  typeOptions,
  cycleOptions,
  uomSource,
  history,
  edit,
  deactivate,
  dispose,
  isRetiring,
  onEdit,
  onDeactivate,
  onDispose,
}: GaugeDetailPaneProps) => {
  if (!hasSelection) {
    return (
      <EmptyState
        size="sm"
        icon={
          <span className="inspection-standard-empty-icon">
            <Icon name="layers" size={20} />
          </span>
        }
        title={t.detail.selectTitle}
        description={t.detail.select}
      />
    );
  }

  if (isError) return loadError;

  if (gauge === null) return <Skeleton variant="rect" height="10rem" />;

  const cycle =
    gauge.calibrationCycleTypeCode == null || gauge.calibrationCycleInterval == null
      ? null
      : t.fields.cycleEvery(
          gauge.calibrationCycleInterval,
          gauge.calibrationCycleTypeCode,
          codeLabel(gauge.calibrationCycleTypeCode, cycleOptions),
        );
  const precision =
    gauge.precisionValue == null || gauge.precisionUomId == null
      ? null
      : `${String(gauge.precisionValue)} ${lookupDisplayLabel(uomSource, String(gauge.precisionUomId))}`;
  const badge = <CalibrationBadge judgment={judgeCalibration(gauge, today)} />;

  return (
    <div className="gauge-master-detail">
      <div className="gauge-master-detail-head">
        <h2 className="pane-title">{gauge.equipmentName}</h2>
        <span className="gauge-master-detail-code">{gauge.equipmentCode}</span>
        <StateChip gauge={gauge} />
        <div className="form-actions gauge-master-detail-actions">
          <Button
            size="sm"
            variant="outlined"
            leadingIcon={<Icon name="edit" size={16} aria-hidden />}
            aria-label={t.actions.editRow(gauge.equipmentCode)}
            disabled={!edit.enabled}
            title={edit.reason ?? undefined}
            onClick={onEdit}
          >
            {t.fields.edit}
          </Button>
          <Button
            size="sm"
            variant="outlined"
            leadingIcon={<Icon name="block" size={16} aria-hidden />}
            disabled={isRetiring || !deactivate.enabled}
            title={deactivate.reason ?? undefined}
            onClick={onDeactivate}
          >
            {t.retire.deactivateConfirm}
          </Button>
          <Button
            size="sm"
            variant="outlined"
            leadingIcon={<Icon name="delete" size={16} aria-hidden />}
            disabled={isRetiring || !dispose.enabled}
            title={dispose.reason ?? undefined}
            onClick={onDispose}
          >
            {t.retire.disposeConfirm}
          </Button>
        </div>
      </div>

      <table className="gauge-master-info-table">
        <tbody>
          <tr>
            <th scope="row">{t.fields.gaugeType}</th>
            <td>{codeLabel(gauge.equipmentTypeCode, typeOptions)}</td>
            <th scope="row">{t.fields.precision}</th>
            <td>{orNotRecorded(precision)}</td>
          </tr>
          {gauge.calibrationRequired ? (
            <>
              <tr>
                <th scope="row">{t.fields.calibrationCycle}</th>
                <td>{orNotRecorded(cycle)}</td>
                <th scope="row">{t.fields.calibration}</th>
                <td>{badge}</td>
              </tr>
              <tr>
                <th scope="row">{t.fields.lastCalibrationDate}</th>
                <td>{orNotRecorded(gauge.lastCalibrationDate)}</td>
                <th scope="row">{t.fields.calibrationDueDate}</th>
                <td>{orNotRecorded(gauge.calibrationDueDate)}</td>
              </tr>
            </>
          ) : (
            <tr>
              <th scope="row">{t.fields.calibration}</th>
              <td colSpan={3}>{badge}</td>
            </tr>
          )}
        </tbody>
      </table>

      {history}
    </div>
  );
};
