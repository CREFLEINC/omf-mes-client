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

/** 값이 없는 칸. 빈칸으로 두지 않고 「-」를 넣는다(공유계약 G-9). */
const orNotRecorded = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? t.fields.notRecorded : value;

export interface GaugeDetailPaneProps {
  /** 고른 계측기가 있는가 — 없으면 「선택하세요」 안내만 */
  hasSelection: boolean;
  /** 상세 응답. 불러오는 중이면 `null` */
  gauge: Equipment | null;
  isError: boolean;
  /** 상세 읽기 실패 안내 자리(다시 시도 포함) */
  loadError: ReactNode;
  today: string;
  typeOptions: CodeOption[];
  cycleOptions: CodeOption[];
  uomSource: LookupSource;
  /** 검교정 이력 */
  history: ReactNode;
  /** 수정을 지금 할 수 있는가 — 폐기된 계측기는 서버가 막는다 */
  edit: ActionAvailability;
  /** 사용 중지를 지금 할 수 있는가 — 못 하면 단추를 잠근다(사유는 마우스를 올리면 보인다) */
  deactivate: ActionAvailability;
  /** 폐기를 지금 할 수 있는가 */
  dispose: ActionAvailability;
  /** 사용 중지 · 폐기가 나가는 중 */
  isRetiring: boolean;
  onEdit: () => void;
  onDeactivate: () => void;
  onDispose: () => void;
}

/**
 * 계측기 상세 — 머리 한 줄(계측기명 · 번호 · 상태 · [수정][사용 중지][폐기])과 항목 | 값 표, 아래 검교정 이력.
 *
 * 2026-12-09 사용자 결정 안 B — 수정 단추를 목록 「관리」 열에서 이 머리로 옮겼고, 번호 · 이름 · 상태는 머리에
 * 두어 표에서 뺐다. 검교정 대상이 아니면 주기 · 날짜 줄 대신 「대상 아님」 한 칸만 둔다.
 */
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

      {/* 항목 | 값 | 항목 | 값 네 칸(#369 · 단말 관리 단말 정보 표와 같은 모양). 좁으면 두 칸으로 접는다. */}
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
