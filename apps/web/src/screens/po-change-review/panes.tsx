import {
  AlertBanner,
  Chip,
  type Column,
  EmptyState,
  Icon,
  Radio,
  RadioGroup,
  SkeletonText,
  Table,
  TextArea,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';

import { CutHint } from '../../patterns/cut-hint';
import { InfoTip } from '../../patterns/info-tip';
import { ListTable } from '../../patterns/list-table';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { reasonError, REASON_MAX, type DecisionCode, type DecisionDraft } from './decision';
import {
  changedFieldsSummary,
  qtyDeltaOf,
  type AffectedWorkOrder,
  type ChangedField,
  type ChangeNotification,
} from './types';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.poChangeReview;

const PaneTitle = ({ icon, children }: { icon: string; children: ReactNode }) => (
  <h2 className="po-change-review-title">
    <Icon name={icon} size={20} aria-hidden />
    {children}
  </h2>
);

const SOURCE_PATH = '/master-data/integration-sync';

const STATUS_TONE: Readonly<Record<string, 'info' | 'success' | 'warning' | 'error' | 'idle'>> = {
  IN_PROGRESS: 'info',
  RELEASED: 'info',
  COMPLETED: 'success',
  CLOSED: 'success',
  SUSPENDED: 'warning',
  CANCELLED: 'error',
};

const dateTimeText = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};

export interface NotificationListProps {
  rows: ChangeNotification[];
  selectedId: number | null;
  isLoading: boolean;
  error: ReactNode;
  onSelect: (productionOrderId: number) => void;
}

const changedFieldsText = (row: ChangeNotification): string => {
  const summary = changedFieldsSummary(row.lastChange);
  if (summary === null) return t.list.changedFieldsUnknown;
  return summary === '' ? t.list.changedFieldsOutOfScope : summary;
};

export const NotificationList = ({
  rows,
  selectedId,
  isLoading,
  error,
  onSelect,
}: NotificationListProps) => {
  const columns: Column<ChangeNotification>[] = [
    {
      key: 'receivedAt',
      header: t.list.fields.receivedAt,
      align: 'center',
      width: '152px',
      render: (row) =>
        row.lastChange === null
          ? messages.common.reference.unknown
          : dateTimeText(row.lastChange.receivedAt),
    },
    {
      key: 'productionOrderNo',
      header: t.list.fields.productionOrderNo,
      width: '160px',
      align: 'center',
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.productionOrderNo}>
          {row.productionOrderNo}
        </CutHint>
      ),
    },
    {
      key: 'changedFields',
      header: t.list.fields.changedFields,
      render: (row) => {
        const text = changedFieldsText(row);
        return (
          <CutHint className="cut-hint-text" text={text}>
            {text}
          </CutHint>
        );
      },
    },
    {
      key: 'acknowledged',
      header: t.list.fields.acknowledged,
      width: '96px',
      align: 'center',
      render: (row) =>
        row.acknowledgedAt === null ? (
          <Chip status="warning">{t.list.unacknowledgedChip}</Chip>
        ) : (
          <Chip>{t.list.acknowledgedChip}</Chip>
        ),
    },
  ];

  if (error !== null && error !== undefined) return error;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.list.loading}>
        <SkeletonText lines={3} />
      </div>
    );
  }

  return (
    <ListTable
      label={t.panes.list}
      storageKey="omf-mes:po-change-review:columns:notifications"
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.productionOrderId)}
      pick={{
        columnKey: 'productionOrderNo',
        currentId: selectedId === null ? null : String(selectedId),
        onPick: (row) => onSelect(row.productionOrderId),
        label: (row) => t.list.selectRow(row.productionOrderNo),
      }}
      empty={
        <EmptyState size="sm" live title={t.list.empty} description={t.list.emptyDescription} />
      }
    />
  );
};

export interface DiffPaneProps {
  selected: ChangeNotification | null;
  uoms: LookupSource;
}

const noteOf = (field: ChangedField, orderQty: number): string => {
  const delta = qtyDeltaOf(field, orderQty);
  if (delta !== null && delta !== 0) {
    return delta > 0 ? t.diff.decrease(String(delta)) : t.diff.increase(String(-delta));
  }
  return field.beforeText === field.afterText ? t.diff.same : '';
};

export const DiffPane = ({ selected, uoms }: DiffPaneProps) => {
  if (selected === null) {
    return (
      <section className="pane po-change-review-pane" aria-label={t.panes.diff}>
        <PaneTitle icon="description">{t.panes.diff}</PaneTitle>
        <EmptyState size="sm" title={t.diff.selectFirst} />
      </section>
    );
  }

  const change = selected.lastChange;
  const uomLabel = lookupDisplayLabel(uoms, selected.uomId);
  const withUom = (field: ChangedField, text: string): string =>
    field.field === 'ORDER_QTY' && uomLabel !== '' ? `${text} ${uomLabel}` : text;
  const columns: Column<ChangedField>[] = [
    { key: 'field', header: t.diff.columns.field, align: 'center', render: (row) => row.label },
    {
      key: 'before',
      header: t.diff.columns.before,
      render: (row) => withUom(row, row.beforeText),
    },
    { key: 'after', header: t.diff.columns.after, render: (row) => withUom(row, row.afterText) },
    { key: 'note', header: t.diff.columns.note, render: (row) => noteOf(row, selected.orderQty) },
  ];

  return (
    <section className="pane po-change-review-pane" aria-label={t.panes.diff}>
      <PaneTitle icon="description">{t.panes.diff}</PaneTitle>
      {change === null ? (
        <p className="iqc-inspection-action-note po-change-review-note" data-tone="info">
          <Icon name="info" size={16} aria-hidden />
          {t.diff.noLastChange}
          <span className="po-change-review-note-bar" aria-hidden="true">
            |
          </span>
          <Link to={SOURCE_PATH}>{t.diff.viewSource}</Link>
        </p>
      ) : (
        <>
          <p className="field-note">{t.diff.receivedAt(dateTimeText(change.receivedAt))}</p>
          {change.changedFields.length === 0 ? (
            <div className="banner-slot">
              <AlertBanner variant="info">{t.diff.outOfScope}</AlertBanner>
            </div>
          ) : (
            <Table
              className="po-change-review-table po-change-review-diff"
              caption={<span className="po-change-review-table-caption">{t.panes.diff}</span>}
              density="compact"
              columns={columns}
              rows={change.changedFields}
              getRowId={(row) => row.field}
            />
          )}
        </>
      )}
    </section>
  );
};

export interface WorkOrderPaneProps {
  rows: AffectedWorkOrder[];
  isLoading: boolean;
  isError: boolean;
  hasSelection: boolean;
  statusNameOf: (code: string) => string;
  overProduced: readonly AffectedWorkOrder[];
  changedQty: number | null;
  showAdjustments: boolean;
  adjustments: Readonly<Record<string, string>>;
  adjustmentErrors: Readonly<Record<string, string>>;
  onChangeAdjustment: (workOrderId: number, value: string) => void;
}

export const WorkOrderPane = ({
  rows,
  isLoading,
  isError,
  hasSelection,
  statusNameOf,
  overProduced,
  changedQty,
  showAdjustments,
  adjustments,
  adjustmentErrors,
  onChangeAdjustment,
}: WorkOrderPaneProps) => {
  const columns: Column<AffectedWorkOrder>[] = [
    {
      key: 'workOrderNo',
      header: t.workOrders.fields.workOrderNo,
      align: 'center',
      render: (row) => <span className="nowrap-cell">{row.workOrderNo}</span>,
    },
    {
      key: 'qty',
      header: t.workOrders.fields.qty,
      align: 'center',
      render: (row) => String(row.orderQty),
    },
    {
      key: 'status',
      header: t.workOrders.fields.status,
      align: 'center',
      render: (row) => (
        <Chip size="sm" status={STATUS_TONE[row.statusCode] ?? 'idle'}>
          {statusNameOf(row.statusCode)}
        </Chip>
      ),
    },
    {
      key: 'produced',
      header: t.workOrders.fields.produced,
      align: 'center',
      render: (row) =>
        row.producedQty === null ? messages.common.reference.unknown : String(row.producedQty),
    },
    {
      key: 'mismatch',
      header: t.workOrders.fields.mismatch,
      align: 'center',
      render: (row) =>
        row.poMismatch ? <Chip status="error">{t.workOrders.mismatchChip}</Chip> : '—',
    },
    ...(showAdjustments
      ? [
          {
            key: 'adjust',
            header: t.workOrders.fields.adjustQty,
            align: 'center',
            render: (row: AffectedWorkOrder) => (
              <TextField
                aria-label={t.workOrders.adjustLabel(row.workOrderNo)}
                value={adjustments[String(row.workOrderId)] ?? ''}
                inputMode="decimal"
                disabled={row.versionNo === null}
                disabledReason={row.versionNo === null ? t.workOrders.adjustLocked : undefined}
                error={adjustmentErrors[String(row.workOrderId)]}
                onChange={(event) => onChangeAdjustment(row.workOrderId, event.target.value)}
              />
            ),
          } satisfies Column<AffectedWorkOrder>,
        ]
      : []),
  ];

  return (
    <section className="pane po-change-review-pane" aria-label={t.panes.workOrders}>
      <h2 className="po-change-review-title">
        <Icon name="layers" size={20} aria-hidden />
        {hasSelection && !isError && !isLoading
          ? t.panes.workOrdersCount(rows.length)
          : t.panes.workOrders}
        {hasSelection && !isError && !isLoading && showAdjustments && rows.length > 0 && (
          <InfoTip text={t.workOrders.adjustHelp} />
        )}
      </h2>
      {!hasSelection ? (
        <EmptyState size="sm" title={t.diff.selectFirst} />
      ) : isError ? (
        <AlertBanner variant="error">{t.workOrders.loadFailed}</AlertBanner>
      ) : isLoading ? (
        <div role="status" aria-label={t.workOrders.loading}>
          <SkeletonText lines={3} />
        </div>
      ) : (
        <>
          <Table
            className="po-change-review-table"
            caption={<span className="po-change-review-table-caption">{t.panes.workOrders}</span>}
            density="compact"
            columns={columns}
            rows={rows}
            getRowId={(row) => String(row.workOrderId)}
            empty={<EmptyState size="sm" title={t.workOrders.empty} />}
          />
          {overProduced.length > 0 && changedQty !== null && (
            <div className="banner-slot">
              <AlertBanner variant="warning">
                {t.workOrders.producedOverWarning(
                  String(Math.max(...overProduced.map((one) => one.producedQty ?? 0))),
                  String(changedQty),
                )}
              </AlertBanner>
            </div>
          )}
        </>
      )}
    </section>
  );
};

export interface DecisionPaneProps {
  draft: DecisionDraft;
  showError: boolean;
  warnings: { mismatch: boolean; applyWithoutAdjustment: boolean };
  blockedNote?: string;
  footer: ReactNode;
  onChange: (patch: Partial<DecisionDraft>) => void;
}

export const DecisionPane = ({
  draft,
  showError,
  warnings,
  blockedNote,
  footer,
  onChange,
}: DecisionPaneProps) => {
  const labelId = useId();

  return (
    <>
      {blockedNote !== undefined && (
        <p
          className="iqc-inspection-action-note po-change-review-note"
          data-tone="warning"
          role="status"
        >
          <Icon name="warning" size={16} aria-hidden />
          {blockedNote}
        </p>
      )}
      <section className="pane po-change-review-pane" aria-label={t.panes.decision}>
        <h2 className="po-change-review-title">
          <Icon name="settings" size={20} aria-hidden />
          <span id={labelId}>{t.panes.decision}</span>
          <InfoTip text={t.withdrawn.cancelFollowUp} />
        </h2>

        <RadioGroup
          name="po-change-decision"
          className="po-change-review-choices"
          value={draft.decision ?? ''}
          aria-labelledby={labelId}
          onChange={(next) => onChange({ decision: next as DecisionCode })}
        >
          <Radio value="APPLY" aria-label={t.decision.apply} aria-describedby={`${labelId}-apply`}>
            <span className="po-change-review-choice">
              {t.decision.apply}
              <small id={`${labelId}-apply`}>{t.decision.applyHint}</small>
            </span>
          </Radio>
          <Radio
            value="PROCEED"
            aria-label={t.decision.proceed}
            aria-describedby={`${labelId}-proceed`}
          >
            <span className="po-change-review-choice">
              {t.decision.proceed}
              <small id={`${labelId}-proceed`}>{t.decision.proceedHint}</small>
            </span>
          </Radio>
        </RadioGroup>

        {draft.decision === 'PROCEED' && (
          <>
            <TextArea
              label={t.decision.reasonLabel}
              value={draft.reason}
              required
              fullWidth
              rows={3}
              maxLength={REASON_MAX}
              error={showError ? reasonError(draft) : undefined}
              onChange={(event) => onChange({ reason: event.target.value })}
            />
            <div className="banner-slot">
              <AlertBanner variant="warning">{t.decision.proceedNote}</AlertBanner>
            </div>
          </>
        )}

        {warnings.applyWithoutAdjustment && (
          <div className="banner-slot">
            <AlertBanner variant="warning">{t.decision.applyWithoutAdjustment}</AlertBanner>
          </div>
        )}

        {footer}
      </section>
    </>
  );
};
