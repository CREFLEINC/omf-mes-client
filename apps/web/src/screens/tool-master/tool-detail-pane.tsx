import { Button, EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import type { ActionAvailability } from './asset-actions';
import { PM_CYCLE_UNIT_OPTIONS, PM_TRIGGER_OPTIONS, codeLabel } from './code-options';
import { PmBadge } from './pm-badge';
import { judgePm } from './pm-status';
import { availableShots, isOverUsed, shotUsage } from './shot-counts';
import { countText, figureText, ratioText } from './shot-text';
import type { Mold } from './types';

const t = messages.toolMaster;
const EMPTY = messages.common.reference.empty;

export interface ToolDetailPaneProps {
  /** 상세 응답의 툴 — 목록 줄보다 새 값이다. */
  tool: Mold;
  plantName: string;
  typeLabel: string;
  statusLabel: string;
  /** 이 툴로 발행된 라벨 회차 수. 모르면 `null`. */
  labelIssueCount: number | null;
  deactivate: ActionAvailability;
  dispose: ActionAvailability;
  onEdit: () => void;
  onDeactivate: () => void;
  onDispose: () => void;
}

/** 수치 칸 — 값이 아니라 «값이 없는 사유»면 흐린 글자로 둔다(목록 칸과 같은 모양). */
const figureValue = (
  figure: ReturnType<typeof availableShots>,
  format: (value: number) => string,
): ReactNode =>
  figure.kind === 'value' ? (
    format(figure.value)
  ) : (
    <span className="tool-master-figure-missing">{figureText(figure, format)}</span>
  );

/** 예방보전 주기 — 간격과 단위를 한 값으로(「6개월」). 날짜 축을 쓰지 않으면 비어 있다. */
const cycleText = (tool: Mold): string => {
  const interval = tool.pmCycleInterval;
  const unit = tool.pmCycleUnitCode;
  if (interval === null || interval === undefined || unit === null || unit === undefined) {
    return EMPTY;
  }
  return `${String(interval)}${codeLabel(unit, PM_CYCLE_UNIT_OPTIONS)}`;
};

/**
 * 툴 상세(입고 관리 짜임의 오른쪽 구획 · 사용자 지시 2026-12-11). 위 [사용 중지] [폐기 처리] [수정], 아래 격자 표.
 *
 * ⛔ **누계 타발수 · 마지막 예방보전일은 여기서도 읽기만 한다** — 더하는 것은 툴 사용실적 입력이고 되돌리는 것은 툴 예방보전
 * 실적 등록이다(스펙 §6 · 공유계약 B-13).
 * ⭐ 사용 중지 · 폐기는 감추지 않고 잠근다(공유계약 G-2) — 잠긴 까닭은 마우스를 올리면 뜬다.
 */
export const ToolDetailPane = ({
  tool,
  plantName,
  typeLabel,
  statusLabel,
  labelIssueCount,
  deactivate,
  dispose,
  onEdit,
  onDeactivate,
  onDispose,
}: ToolDetailPaneProps) => {
  const usage = shotUsage(tool);
  const reduced = tool.activeCavityCount < tool.cavityCount;

  const cells: DetailHeadCell[] = [
    { key: 'moldCode', label: t.fields.toolCode, value: tool.moldCode, code: true },
    { key: 'moldName', label: t.fields.toolName, value: tool.moldName, size: 'wide' },
    { key: 'toolType', label: t.fields.toolType, value: typeLabel },
    { key: 'plant', label: t.fields.plant, value: plantName === '' ? EMPTY : plantName },
    { key: 'status', label: t.fields.status, value: statusLabel },
    {
      key: 'isActive',
      label: t.fields.isActive,
      value: tool.isActive ? messages.common.usage.active : messages.common.usage.inactive,
    },
    { key: 'cavityCount', label: t.fields.cavityCount, value: countText(tool.cavityCount) },
    {
      key: 'activeCavityCount',
      label: t.fields.activeCavityCount,
      value: countText(tool.activeCavityCount),
    },
    /* 줄여 쓸 때만 까닭 칸을 둔다 — 전부 쓰면 적을 것이 없다. */
    ...(reduced && tool.activeCavityReason !== null && tool.activeCavityReason !== ''
      ? [
          {
            key: 'activeCavityReason',
            label: t.detail.labels.activeCavityReason,
            value: tool.activeCavityReason,
            size: 'wide' as const,
          },
        ]
      : []),
    {
      key: 'guaranteedShotCount',
      label: t.fields.guaranteedShotCount,
      value:
        tool.guaranteedShotCount === null || tool.guaranteedShotCount === undefined
          ? EMPTY
          : countText(tool.guaranteedShotCount),
    },
    {
      key: 'currentShotCount',
      label: t.fields.currentShotCount,
      value: countText(tool.currentShotCount),
    },
    {
      key: 'availableShotCount',
      label: t.fields.availableShotCount,
      value: figureValue(availableShots(tool), countText),
    },
    {
      key: 'shotUsageRatio',
      label: t.fields.shotUsageRatio,
      value: isOverUsed(usage) ? (
        <span className="figure-alert">{figureText(usage, ratioText)}</span>
      ) : (
        figureValue(usage, ratioText)
      ),
    },
    { key: 'pm', label: t.fields.pm, value: <PmBadge judgment={judgePm(tool)} /> },
    {
      key: 'pmTriggerType',
      label: t.detail.labels.pmTriggerType,
      value:
        tool.pmTriggerTypeCode === undefined
          ? EMPTY
          : codeLabel(tool.pmTriggerTypeCode, PM_TRIGGER_OPTIONS),
    },
    { key: 'pmCycle', label: t.fields.pmCycle, value: cycleText(tool) },
    { key: 'lastPmDate', label: t.fields.lastPmDate, value: tool.lastPmDate ?? EMPTY },
    { key: 'nextPmDate', label: t.detail.labels.nextPmDate, value: tool.nextPmDate ?? EMPTY },
    {
      key: 'labelIssueCount',
      label: t.fields.labelIssueCount,
      value: labelIssueCount === null ? EMPTY : t.form.labelIssued(labelIssueCount),
    },
  ];

  return (
    <div className="tool-master-detail">
      <div className="tool-master-detail-actions">
        {/* 잠긴 단추는 마우스 이벤트를 받지 않아 까닭(title)을 감싼 칸에 단다(#360). */}
        <span title={deactivate.enabled ? undefined : (deactivate.reason ?? undefined)}>
          <Button
            variant="outlined"
            size="sm"
            disabled={!deactivate.enabled}
            leadingIcon={<Icon name="block" size={16} aria-hidden />}
            onClick={onDeactivate}
          >
            {t.retire.deactivateConfirm}
          </Button>
        </span>
        <span title={dispose.enabled ? undefined : (dispose.reason ?? undefined)}>
          <Button
            variant="outlined"
            size="sm"
            disabled={!dispose.enabled}
            leadingIcon={<Icon name="delete" size={16} aria-hidden />}
            onClick={onDispose}
          >
            {t.retire.disposeConfirm}
          </Button>
        </span>
        <Button
          variant="outlined"
          size="sm"
          leadingIcon={<Icon name="edit" size={16} aria-hidden />}
          onClick={onEdit}
        >
          {t.detail.edit}
        </Button>
      </div>
      <DetailHead label={t.detail.title} cells={cells} />
    </div>
  );
};

/** 아무것도 고르지 않았을 때 — 다른 목록 · 상세 화면과 같은 안내. */
export const ToolDetailEmpty = () => (
  <EmptyState
    size="sm"
    title={t.detail.notSelectedTitle}
    description={t.detail.notSelectedDescription}
  />
);
