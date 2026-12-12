import { Button, Checkbox, Dialog, SkeletonText, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import {
  groupPlanDefectCodes,
  useActiveDefectGroups,
  type DefectGroup,
} from '../../patterns/defect-code-groups';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { planToFormValues, toPlanUpdate } from './plan-mappers';
import { planDetailPath, planKeys } from './queries';
import type { InspectionPlan } from './types';

type PlanDefectCode = components['schemas']['InspectionPlanDefectCode'];

const t = messages.inspectionStandard.defectCodes;

export interface PlanDefectCodesProps {
  plan: InspectionPlan;
  defectCodes: readonly PlanDefectCode[];
  canEdit: boolean;
}

export const PlanDefectCodes = ({ plan, defectCodes, canEdit }: PlanDefectCodesProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const groups = groupPlanDefectCodes(defectCodes, false);
  const inactiveIds = new Set(
    defectCodes.filter((code) => !code.isActive).map((code) => code.defectCodeId),
  );
  const cells: DetailHeadCell[] = groups.map((group) => ({
    key: String(group.id),
    label: group.name,
    size: 'wide',
    value: group.children
      .map((child) => (inactiveIds.has(child.id) ? `${child.name}(${t.inactive})` : child.name))
      .join(' · '),
  }));

  return (
    <section className="detail-section inspection-standard-defect-codes" aria-label={t.title}>
      <div className="detail-section-head">
        <h3>{t.title}</h3>
        {defectCodes.length > 0 && (
          <span className="inspection-standard-defect-count">{t.count(defectCodes.length)}</span>
        )}
        {canEdit && (
          <Button
            variant="outlined"
            size="sm"
            className="inspection-standard-defect-edit"
            aria-label={t.editLabel}
            onClick={() => setIsOpen(true)}
          >
            {t.edit}
          </Button>
        )}
      </div>
      {cells.length === 0 ? (
        <p className="inspection-standard-defect-empty">{t.empty}</p>
      ) : (
        <DetailHead label={t.title} className="inspection-standard-defect-grid" cells={cells} />
      )}
      {isOpen && (
        <DefectCodePickerDialog
          plan={plan}
          defectCodes={defectCodes}
          onClose={() => setIsOpen(false)}
        />
      )}
    </section>
  );
};

interface DefectCodePickerDialogProps {
  plan: InspectionPlan;
  defectCodes: readonly PlanDefectCode[];
  onClose: () => void;
}

const DefectCodePickerDialog = ({ plan, defectCodes, onClose }: DefectCodePickerDialogProps) => {
  const { client } = useApiClient();
  const toast = useToast();
  const master = useActiveDefectGroups();
  const [picked, setPicked] = useState<ReadonlySet<number>>(
    () => new Set(defectCodes.filter((code) => code.isActive).map((code) => code.defectCodeId)),
  );
  const keptInactive = defectCodes
    .filter((code) => !code.isActive)
    .map((code) => code.defectCodeId);

  const write = useMasterWrite<number[], unknown>({
    request: (defectCodeIds, headers) =>
      client.PUT('/quality/inspection-plans/{inspectionPlanId}', {
        params: {
          path: { inspectionPlanId: plan.inspectionPlanId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: { ...toPlanUpdate(planToFormValues(plan)), defectCodeIds },
      }),
    etagPath: planDetailPath(plan.inspectionPlanId),
    invalidateKeys: [planKeys.all],
    knownFields: [],
    onSuccess: () => {
      toast.show({ variant: 'success', description: messages.common.saved });
      onClose();
    },
  });

  const toggle = (ids: readonly number[], on: boolean): void => {
    setPicked((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const renderGroup = (group: DefectGroup) => {
    const ids = group.children.map((child) => child.id);
    const count = ids.filter((id) => picked.has(id)).length;
    return (
      <fieldset key={group.id} className="inspection-standard-defect-pick-group">
        <legend>
          <Checkbox
            checked={count === ids.length}
            indeterminate={count > 0 && count < ids.length}
            aria-label={t.pickAll(group.name)}
            onChange={() => toggle(ids, count < ids.length)}
          >
            {`${group.code} · ${group.name}`}
          </Checkbox>
        </legend>
        <div className="inspection-standard-defect-pick-items">
          {group.children.map((child) => (
            <Checkbox
              key={child.id}
              checked={picked.has(child.id)}
              onChange={() => toggle([child.id], !picked.has(child.id))}
            >
              {child.name}
            </Checkbox>
          ))}
        </div>
      </fieldset>
    );
  };

  return (
    <Dialog
      open
      size="lg"
      title={t.dialogTitle}
      className="dialog-icon-edit"
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={onClose}
      footer={
        <>
          <span className="field-note">{t.picked(picked.size)}</span>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button
            disabled={master.data === undefined || write.isSaving}
            loading={write.isSaving}
            onClick={() => write.write([...picked, ...keptInactive])}
          >
            {messages.common.save}
          </Button>
        </>
      }
    >
      <SaveErrorBanner error={write.error} />
      {master.isError ? (
        <LoadErrorBanner error={master.error} onRetry={() => void master.refetch()} />
      ) : master.data === undefined ? (
        <SkeletonText lines={6} />
      ) : (
        <div className="inspection-standard-defect-pick">{master.data.map(renderGroup)}</div>
      )}
    </Dialog>
  );
};
