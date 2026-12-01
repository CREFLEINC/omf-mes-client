import { Button, EmptyState, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { type LookupSource, lookupDisplayLabel } from '../../patterns/lookup-display';
import type { ActionAvailability } from './asset-actions';
import { UsageChip } from '../../patterns/usage-chip';
import { CalibrationBadge } from './calibration-badge';
import { judgeCalibration } from './calibration-status';
import { type CodeOption, codeLabel } from './code-options';
import type { Equipment } from './types';

const t = messages.gaugeMaster;

/** 값이 없는 칸. 빈칸으로 두지 않고 「기록 없음」을 밝힌다(공유계약 G-9). */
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
  statusOptions: CodeOption[];
  cycleOptions: CodeOption[];
  uomSource: LookupSource;
  /** 검교정 이력(읽기 전용) */
  history: ReactNode;
  /** 사용 중지를 지금 할 수 있는가 — 못 하면 단추를 잠근다(사유는 마우스를 올리면 보인다) */
  deactivate: ActionAvailability;
  /** 폐기를 지금 할 수 있는가 */
  dispose: ActionAvailability;
  /** 사용 중지 · 폐기가 나가는 중 */
  isRetiring: boolean;
  onDeactivate: () => void;
  onDispose: () => void;
}

/**
 * 계측기 상세(omf-all-around#369) — 값은 읽기만 한다. 고치기는 목록 줄의 「수정」 단추가 여는 창에서 한다.
 * 되돌릴 수 없는 두 처리(사용 중지 · 폐기)는 상자 오른쪽 위에 작게 둔다(공지 상세와 같은 자리).
 */
export const GaugeDetailPane = ({
  hasSelection,
  gauge,
  isError,
  loadError,
  today,
  typeOptions,
  statusOptions,
  cycleOptions,
  uomSource,
  history,
  deactivate,
  dispose,
  isRetiring,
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
      : `${String(gauge.calibrationCycleInterval)} ${codeLabel(gauge.calibrationCycleTypeCode, cycleOptions)}`;
  const precision =
    gauge.precisionValue == null || gauge.precisionUomId == null
      ? null
      : `${String(gauge.precisionValue)} ${lookupDisplayLabel(uomSource, String(gauge.precisionUomId))}`;

  return (
    <div className="gauge-master-detail">
      <div className="gauge-master-detail-head">
        <h2 className="pane-title">{t.detail.title}</h2>
        <div className="form-actions gauge-master-detail-actions">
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

      <div className="gauge-master-detail-summary">
        {/* 첫 줄 — 검교정 대상 · 계측기번호 · 계측기명을 한 줄에(#369 사용자 지시). */}
        <dl className="gauge-master-detail-row gauge-master-detail-key">
          <div>
            <dt className="field-label">{t.fields.calibrationRequired}</dt>
            <dd>
              <CalibrationBadge judgment={judgeCalibration(gauge, today)} />
            </dd>
          </div>
          <div>
            <dt className="field-label">{t.fields.gaugeCode}</dt>
            <dd>{gauge.equipmentCode}</dd>
          </div>
          <div>
            <dt className="field-label">{t.fields.gaugeName}</dt>
            <dd>{gauge.equipmentName}</dd>
          </div>
        </dl>
        <dl className="gauge-master-detail-row">
          <div>
            <dt className="field-label">{t.fields.gaugeType}</dt>
            <dd>{codeLabel(gauge.equipmentTypeCode, typeOptions)}</dd>
          </div>
          <div>
            <dt className="field-label">{t.fields.status}</dt>
            <dd>{codeLabel(gauge.statusCode, statusOptions)}</dd>
          </div>
          <div>
            <dt className="field-label">{t.fields.isActive}</dt>
            <dd>
              <UsageChip isActive={gauge.isActive} />
            </dd>
          </div>
          <div>
            <dt className="field-label">{t.fields.precision}</dt>
            <dd>{orNotRecorded(precision)}</dd>
          </div>
        </dl>
        <dl className="gauge-master-detail-row">
          <div>
            <dt className="field-label">{t.fields.calibrationCycle}</dt>
            <dd>{orNotRecorded(cycle)}</dd>
          </div>
          <div>
            <dt className="field-label">{t.fields.lastCalibrationDate}</dt>
            <dd>{orNotRecorded(gauge.lastCalibrationDate)}</dd>
          </div>
          <div>
            <dt className="field-label">{t.fields.calibrationDueDate}</dt>
            <dd>{orNotRecorded(gauge.calibrationDueDate)}</dd>
          </div>
        </dl>
      </div>

      {history}
    </div>
  );
};
