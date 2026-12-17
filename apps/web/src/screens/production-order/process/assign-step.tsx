import './assign-grid.css';
import { Button, Chip, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { ProductionOrderFact } from '../types';
import { AdjustableNativeTable } from './adjustable-table';
import { AssignEditor, type AssignRowHandle } from './assign-editor';
import { MoldBulkApply, type MoldBulkLine } from './mold-bulk-apply';
import { formatQty } from './process-model';
import { useMoldSource } from './reference-sources';
import type { OrderWorkOrder } from './queries';

const t = messages.erpWorkOrderFlow.process.assign;

export interface AssignStepProps {
  readOnly?: boolean;
  statusNameOf?: (code: string) => string;
  actionTargetId?: string;
  itemLabel?: string;
  workOrders: OrderWorkOrder[] | undefined;
  blockedIds: ReadonlySet<number> | undefined;
  plantId: number | null;
  erpStorage?: Pick<ProductionOrderFact, 'erpStorageLocationCode' | 'erpStorageWarehouse'>;
  planDateOf: (productionPlanId: number) => string | null;
  lineNameOf?: (lineId: number | null) => string;
  uomLabelOf?: (uomId: number) => string;
  selectedId: number | null;
  cleared?: boolean;
  onSelect: (workOrderId: number | null) => void;
  onDirtyChange: (dirty: boolean) => void;
}

export const AssignStep = ({
  readOnly = false,
  statusNameOf,
  actionTargetId,
  workOrders,
  blockedIds,
  plantId,
  erpStorage,
  planDateOf,
  lineNameOf,
  uomLabelOf,
  selectedId,
  onSelect,
  onDirtyChange,
}: AssignStepProps) => {
  const handles = useRef(new Map<number, AssignRowHandle>());
  const [dirtyIds, setDirtyIds] = useState<ReadonlySet<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const moldSource = useMoldSource(plantId);
  const [actionTarget, setActionTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setActionTarget(actionTargetId === undefined ? null : document.getElementById(actionTargetId));
  }, [actionTargetId]);

  const dirty = dirtyIds.size > 0;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const firstDirty = [...dirtyIds][0];
  useEffect(() => {
    if (firstDirty !== undefined && selectedId === null) onSelect(firstDirty);
  }, [firstDirty, onSelect, selectedId]);

  const perRow = useMemo(() => new Map<number, RowCallbacks>(), []);
  const callbacksOf = useCallback(
    (workOrderId: number): RowCallbacks => {
      const known = perRow.get(workOrderId);
      if (known !== undefined) return known;
      const created: RowCallbacks = {
        onRegister: (handle) => {
          if (handle === null) handles.current.delete(workOrderId);
          else handles.current.set(workOrderId, handle);
        },
        onDirtyChange: (next) =>
          setDirtyIds((current) => {
            if (current.has(workOrderId) === next) return current;
            const copy = new Set(current);
            if (next) copy.add(workOrderId);
            else copy.delete(workOrderId);
            return copy;
          }),
      };
      perRow.set(workOrderId, created);
      return created;
    },
    [perRow],
  );

  if (workOrders === undefined || blockedIds === undefined) return <SkeletonText lines={4} />;

  const pendingCount = readOnly
    ? 0
    : workOrders.filter((row) => blockedIds.has(row.workOrderId)).length;
  const headers = [
    t.columns.workOrderNo,
    t.columns.operation,
    t.columns.quantity,
    `${t.fields.productionLineId} *`,
    t.fields.plannedEquipmentId,
    t.fields.plannedMoldId,
    t.columns.fgWarehouse,
    t.fields.plannedStartAtLocal,
    t.fields.plannedEndAtLocal,
    readOnly ? t.columns.workOrderStatus : t.columns.check,
  ];

  const moldLines = (): MoldBulkLine[] => {
    const counts = new Map<string, number>();
    handles.current.forEach((handle) => {
      const lineId = handle.lineId();
      if (lineId !== '' && handle.moldNeeded()) counts.set(lineId, (counts.get(lineId) ?? 0) + 1);
    });
    return [...counts.entries()].map(([id, count]) => ({
      id,
      count,
      name: lineNameOf?.(Number(id)) ?? messages.erpWoAssign.moldBulk.lineFallback(id),
    }));
  };
  const applyMoldToLine = (lineId: string, mold: { id: string; label: string }): number => {
    let applied = 0;
    handles.current.forEach((handle) => {
      if (handle.lineId() !== lineId || !handle.moldNeeded()) return;
      handle.applyMold(mold.id, mold.label);
      applied += 1;
    });
    return applied;
  };

  const saveAction = (
    <Button
      size="sm"
      variant={actionTargetId === undefined ? 'outlined' : undefined}
      loading={saving}
      disabled={readOnly || !dirty}
      onClick={async () => {
        setSaving(true);
        try {
          for (const id of dirtyIds) await handles.current.get(id)?.save();
        } finally {
          setSaving(false);
        }
      }}
    >
      {t.actions.save}
    </Button>
  );

  return (
    <section className="pane erp-wo-assign-grid-pane" aria-label={t.gridHeading}>
      <div className="section-heading-row">
        <h2 className="section-title">
          {t.gridHeading}{' '}
          <span className="erp-wo-assign-count">
            {t.gridCount(workOrders.length, pendingCount)}
          </span>
        </h2>
        {!readOnly && (
          <div className="assign-editor-actions">
            <MoldBulkApply
              linesOf={moldLines}
              source={moldSource}
              disabled={saving || workOrders.length === 0}
              onApply={applyMoldToLine}
            />
            <Button
              size="sm"
              variant="outlined"
              disabled={saving || workOrders.length === 0}
              onClick={() => handles.current.forEach((handle) => handle.check())}
            >
              {t.actions.check}
            </Button>
            <Button
              size="sm"
              variant="outlined"
              disabled={!dirty || saving}
              onClick={() => dirtyIds.forEach((id) => handles.current.get(id)?.reset())}
            >
              {t.actions.reset}
            </Button>
            {actionTarget === null ? saveAction : createPortal(saveAction, actionTarget)}
          </div>
        )}
      </div>
      {workOrders.length === 0 ? (
        <EmptyState size="sm" title={t.empty} />
      ) : (
        <div className="erp-wo-assign-grid-scroll">
          <AdjustableNativeTable
            storageKey="omf-mes:work-planning:assign-grid-columns:v2"
            className="erp-wo-assign-grid"
            labels={headers}
            widths={COLUMN_WIDTHS}
          >
            <tbody>
              {workOrders.map((row) => {
                const callbacks = callbacksOf(row.workOrderId);
                return (
                  <AssignEditor
                    key={row.workOrderId}
                    row={{
                      workOrderNo: row.workOrderNo,
                      operationName: row.operationName,
                      planDate: planDateOf(row.productionPlanId) ?? '—',
                      quantity:
                        `${formatQty(row.orderQty)} ${uomLabelOf?.(row.uomId) ?? ''}`.trim(),
                      selected: row.workOrderId === selectedId,
                      status: readOnly ? (
                        <Chip size="sm">{statusNameOf?.(row.statusCode) ?? row.statusCode}</Chip>
                      ) : undefined,
                      columnCount: headers.length,
                      onFocus: () => {
                        if (row.workOrderId !== selectedId) onSelect(row.workOrderId);
                      },
                    }}
                    onRegister={callbacks.onRegister}
                    readOnly={readOnly}
                    title={t.editorTitle(row.workOrderNo, row.operationName)}
                    workOrderId={row.workOrderId}
                    plantId={plantId}
                    erpStorage={erpStorage}
                    planDate={planDateOf(row.productionPlanId)}
                    onDirtyChange={callbacks.onDirtyChange}
                    onSaved={noop}
                  />
                );
              })}
            </tbody>
          </AdjustableNativeTable>
        </div>
      )}
    </section>
  );
};

const COLUMN_WIDTHS = [160, 180, 80, 170, 220, 220, 160, 125, 125, 90];

interface RowCallbacks {
  onRegister: (handle: AssignRowHandle | null) => void;
  onDirtyChange: (dirty: boolean) => void;
}

const noop = (): void => undefined;
