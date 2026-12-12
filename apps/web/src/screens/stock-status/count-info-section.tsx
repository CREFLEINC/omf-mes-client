import { Button, Chip, Icon, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { Select } from '../../patterns/select';
import { CloseConfirmDialog } from '../stocktaking/close-confirm-dialog';
import { closeBlockReason } from '../stocktaking/close-guard';
import { toCountClose } from '../stocktaking/close-request';
import { codeNameOf, useStocktakingCodeLists } from '../stocktaking/code-options';
import { useInventoryCountClose } from '../stocktaking/queries';
import type { CountDetailView } from '../stocktaking/types';
import { useAdjustableVariance, useCountStatusNames } from './count-queries';
import { InfoTable } from './detail-block';

const t = messages.stocktaking;
const ts = t.inStatus;

export const statusToneOf = (statusCode: string): 'info' | 'success' | 'idle' =>
  statusCode === 'IN_PROGRESS' ? 'info' : statusCode === 'COMPLETED' ? 'success' : 'idle';

export interface CountInfoActions {
  guard: (action: () => void) => void;
  onAdjust: (count: {
    inventoryCountId: number;
    warehouseId: number;
    countNo: string;
    isBlind: boolean;
  }) => void;
  onClosed: (inventoryCountId: number) => void;
  onReload: () => void;
}

export interface CountInfoSectionProps {
  detail: CountDetailView;
  isActive: boolean;
  isClosed: boolean;
  warehouseLabel: string;
  isStacked: boolean;
  actions?: CountInfoActions;
  countChoice?: {
    options: { value: string; label: string }[];
    onChange: (inventoryCountId: number) => void;
  };
}

export const showsCountAdjust = (detail: CountDetailView, isActive: boolean): boolean =>
  isActive && detail.summary.closeBlockedReasonCode === 'VARIANCE_UNADJUSTED';

export const CountInfoSection = (props: CountInfoSectionProps) => (
  <CountInfoSectionBody key={props.detail.count.inventoryCountId} {...props} />
);

const CountInfoSectionBody = ({
  detail,
  isActive,
  isClosed,
  warehouseLabel,
  isStacked,
  actions,
  countChoice,
}: CountInfoSectionProps) => {
  const toast = useToast();
  const reasonId = useId();
  const statusNames = useCountStatusNames();
  const codeLists = useStocktakingCodeLists();
  const countId = detail.count.inventoryCountId;

  const [isCloseConfirmVisible, setCloseConfirmVisible] = useState(false);
  const close = useInventoryCountClose({
    inventoryCountId: actions === undefined ? null : countId,
    onSuccess: () => {
      actions?.onClosed(countId);
      toast.show({ variant: 'success', description: ts.closedToast });
    },
  });

  const isWorking = close.isSaving;
  const { summary } = detail;
  const reasonCode = summary.closeBlockedReasonCode ?? null;
  const canClose =
    isActive &&
    (summary.closable ?? closeBlockReason({ summary, hasClosedInSession: false }) === null);
  const adjustable = useAdjustableVariance(
    detail,
    actions !== undefined && showsCountAdjust(detail, isActive),
  );
  const canAdjust = showsCountAdjust(detail, isActive) && adjustable === true;
  const closeReason =
    actions === undefined || !isActive || canClose
      ? null
      : reasonCode === 'COUNT_REMAINING'
        ? ts.closeReasons.COUNT_REMAINING(summary.uncountedCount)
        : reasonCode === 'VARIANCE_UNADJUSTED'
          ? ts.closeReasons.VARIANCE_UNADJUSTED
          : reasonCode === 'STATE_LOCKED'
            ? ts.closeReasons.STATE_LOCKED
            : reasonCode === 'ALREADY_CLOSED'
              ? ts.closeReasons.ALREADY_CLOSED
              : ts.closeReasons.unknown;
  const showActions = actions !== undefined && isActive && reasonCode !== 'COUNT_REMAINING';
  const statusCode = isClosed ? 'COMPLETED' : detail.count.statusCode;

  const statusBadge: ReactNode = (
    <Chip variant="status" size="sm" status={statusToneOf(statusCode)}>
      {statusNames.get(statusCode) ?? statusCode}
    </Chip>
  );

  return (
    <section className="stock-status-count-head" aria-label={ts.countInfoTitle}>
      <div className="stock-status-detail-head stock-status-count-head-title">
        <h3 className="stock-status-detail-title">{ts.countInfoTitle}</h3>
        {countChoice !== undefined && (
          <Select
            size="sm"
            aria-label={ts.countChoiceLabel}
            options={countChoice.options}
            value={String(countId)}
            onChange={(value) => {
              countChoice.onChange(Number(value));
            }}
          />
        )}
        {closeReason !== null && (
          <p
            id={reasonId}
            className="iqc-inspection-action-note stock-status-count-head-note"
            data-tone="warning"
            role="status"
          >
            <Icon name="warning" size={16} aria-hidden />
            {closeReason}
          </p>
        )}
        {showActions && (
          <div className="filter-actions stock-status-count-head-actions">
            {canAdjust && (
              <Button
                variant="outlined"
                size="sm"
                disabled={isWorking}
                onClick={() => {
                  actions.guard(() => {
                    actions.onAdjust({
                      inventoryCountId: countId,
                      warehouseId: detail.count.warehouseId,
                      countNo: detail.count.inventoryCountNo,
                      isBlind: detail.count.blindCount,
                    });
                  });
                }}
              >
                {ts.adjustVariance}
              </Button>
            )}
            <Button
              size="sm"
              disabled={!canClose || isWorking}
              loading={close.isSaving}
              aria-describedby={closeReason === null ? undefined : reasonId}
              onClick={() => {
                setCloseConfirmVisible(true);
              }}
            >
              {t.actions.close}
            </Button>
          </div>
        )}
      </div>
      <InfoTable
        label={ts.countInfoTitle}
        items={[
          {
            key: 'no',
            label: t.table.inventoryCountNo,
            value: (
              <strong className="stock-status-item-code">{detail.count.inventoryCountNo}</strong>
            ),
            wide: !isStacked,
          },
          { key: 'warehouse', label: t.table.warehouse, value: warehouseLabel, wide: !isStacked },
          {
            key: 'type',
            label: t.table.countType,
            value: codeNameOf(codeLists.names.countType, detail.count.countTypeCode),
          },
          { key: 'status', label: t.table.status, value: statusBadge },
          { key: 'planned', label: t.table.plannedDate, value: detail.count.plannedDate },
          {
            key: 'blind',
            label: t.table.blindCount,
            value: detail.count.blindCount ? (
              <Chip variant="status" size="sm" status="idle">
                {ts.blindBadge}
              </Chip>
            ) : (
              t.values.empty
            ),
          },
        ]}
      />
      {actions !== undefined && (
        <>
          <SaveErrorBanner error={close.error} onReload={actions.onReload} />
          {close.error?.kind === 'network' && <p className="field-error">{t.notes.closeRecheck}</p>}
        </>
      )}

      {isCloseConfirmVisible && (
        <CloseConfirmDialog
          summary={{
            countNo: detail.count.inventoryCountNo,
            warehouseName: warehouseLabel,
            plannedDate: detail.count.plannedDate,
            summary: detail.summary,
          }}
          onConfirm={() => {
            setCloseConfirmVisible(false);

            if (isWorking || detail.summary.closable === false) return;

            close.write(toCountClose(new Date()));
          }}
          onClose={() => {
            setCloseConfirmVisible(false);
          }}
        />
      )}
    </section>
  );
};
