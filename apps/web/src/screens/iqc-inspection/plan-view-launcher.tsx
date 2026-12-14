import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useLeaveFor } from '../../patterns/leave-guard';
import { DrawingImages, PlanDialog } from '../parts-iqc-inspection/plan-dialog';
import { useDrawings, useInspectionPlan, usePlanVersion } from '../parts-iqc-inspection/queries';
import { useInspectionItemSpecs } from './queries';
import { useItemNames } from './reference-lookup';
import { useUomLookup } from './uom-lookup';

export interface PlanViewLauncherProps {
  inspectionPlanVersionId: number;
  label: string;
  size?: 'sm' | 'md';
  className?: string;
}

export const PlanViewLauncher = ({
  inspectionPlanVersionId,
  label,
  size = 'md',
  className,
}: PlanViewLauncherProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const versionId = isOpen ? inspectionPlanVersionId : null;
  const version = usePlanVersion(versionId);
  const specs = useInspectionItemSpecs(versionId);
  const plan = useInspectionPlan(version.data?.inspectionPlanId ?? null);
  const drawings = useDrawings(versionId);
  const items = useItemNames([plan.data?.itemId]);
  const uoms = useUomLookup();
  const leaveFor = useLeaveFor();

  return (
    <>
      <Button
        type="button"
        size={size}
        variant="outlined"
        {...(className === undefined ? {} : { className })}
        onClick={() => setIsOpen(true)}
      >
        {label}
      </Button>
      {isOpen && version.data !== undefined && specs.data !== undefined && (
        <PlanDialog
          planCode={plan.data?.inspectionPlanCode ?? '-'}
          itemParts={plan.data?.itemId == null ? null : items.partsOf(plan.data.itemId)}
          version={version.data}
          specs={[...specs.data].sort((a, b) => a.sequenceNo - b.sequenceNo)}
          uomCodeOf={uoms.codeOf}
          drawings={<DrawingImages drawings={drawings.data ?? []} />}
          itemLabels={{
            code: messages.partsIqcInspection.skipped.itemCode,
            name: messages.partsIqcInspection.skipped.itemName,
          }}
          onClose={() => setIsOpen(false)}
          onEdit={(href) => {
            setIsOpen(false);
            leaveFor(href);
          }}
        />
      )}
    </>
  );
};
