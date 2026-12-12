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
  tool: Mold;
  plantName: string;
  typeLabel: string;
  statusLabel: string;
  labelIssueCount: number | null;
  deactivate: ActionAvailability;
  dispose: ActionAvailability;
  onEdit: () => void;
  onDeactivate: () => void;
  onDispose: () => void;
}

const figureValue = (
  figure: ReturnType<typeof availableShots>,
  format: (value: number) => string,
): ReactNode =>
  figure.kind === 'value' ? (
    format(figure.value)
  ) : (
    <span className="tool-master-figure-missing">{figureText(figure, format)}</span>
  );

const cycleText = (tool: Mold): string => {
  const interval = tool.pmCycleInterval;
  const unit = tool.pmCycleUnitCode;
  if (interval === null || interval === undefined || unit === null || unit === undefined) {
    return EMPTY;
  }
  return `${String(interval)}${codeLabel(unit, PM_CYCLE_UNIT_OPTIONS)}`;
};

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

export const ToolDetailEmpty = () => (
  <EmptyState
    size="sm"
    title={t.detail.notSelectedTitle}
    description={t.detail.notSelectedDescription}
  />
);
