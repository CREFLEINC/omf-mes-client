import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { PuEmpty, PuNote, PuSection } from '../../patterns/pop-uniform';

import { toClockLabel, toDurationLabel } from './formatting';
import type { ReasonOption } from './queries';
import type { DowntimeView } from './types';

const t = messages.downtimeRegister;

export interface ReasonGridProps {
  reasons: readonly ReasonOption[];
  reasonCode: string | null;
  reasonsUnavailable: boolean;
  reasonsFailed: boolean;
  disabled: boolean;
  onPick: (code: string) => void;
}

/**
 * 생산 작업 「비가동」 탭의 사유 단추판(사용자 결정 2026-12-11).
 *
 * ⭐ 장갑 낀 손으로 한 번에 누르도록 사유를 큰 단추로 펼친다 — 고르기 칸을 열고 닫는 두 손짓을 없앤다.
 * 사유 목록은 서버가 준 것을 그대로 쓴다(고객이 늘리는 목록이라 화면이 표를 들지 않는다).
 */
export const ReasonGrid = ({
  reasons,
  reasonCode,
  reasonsUnavailable,
  reasonsFailed,
  disabled,
  onPick,
}: ReasonGridProps) => {
  const titleId = useId();

  return (
    <PuSection
      title={t.quick.reasonTitle}
      labelId={titleId}
      meta={<span className="dt-quick-hint">{t.quick.reasonHint}</span>}
    >
      {reasonsUnavailable ? (
        <PuEmpty title={reasonsFailed ? t.errors.reasonsLoadFailed : t.errors.reasonsEmpty} />
      ) : (
        <div className="dt-reasons" role="group" aria-labelledby={titleId}>
          {reasons.map((reason) => (
            <button
              key={reason.code}
              type="button"
              className="dt-reason-btn"
              aria-pressed={reason.code === reasonCode}
              disabled={disabled}
              onClick={() => {
                onPick(reason.code);
              }}
            >
              {reason.name}
            </button>
          ))}
        </div>
      )}
    </PuSection>
  );
};

export interface RunningCardProps {
  downtime: DowntimeView;
  now: Date;
  equipmentName: string | null;
}

/**
 * 진행 중 비가동 — 탭에서는 줄이 아니라 큰 카드로 보인다. 지난 시간은 분 단위(화면 시계가 30초마다 돈다).
 * 종료는 아래 작업 줄의 [비가동 종료]가 맡는다.
 */
export const RunningCard = ({ downtime, now, equipmentName }: RunningCardProps) => {
  const started = new Date(downtime.startedAt);
  const minutes = Number.isNaN(started.getTime())
    ? null
    : Math.max(0, Math.floor((now.getTime() - started.getTime()) / 60_000));
  const clock = toClockLabel(downtime.startedAt) ?? downtime.startedAt;
  const name = downtime.reasonName ?? downtime.reasonCode;

  return (
    <section className="dt-running" aria-label={t.quick.runningTitle}>
      <div className="dt-running-head">
        <span className="dt-running-dot" aria-hidden />
        <b>{t.quick.runningTitle}</b>
        <span className="dt-running-reason">{name}</span>
      </div>
      <div className="dt-running-time">{minutes === null ? '' : toDurationLabel(minutes)}</div>
      <div className="dt-running-since">{t.quick.since(clock, equipmentName)}</div>
    </section>
  );
};

export const RunningLoading = () => <PuNote>{t.ongoing.loading}</PuNote>;
