import { useToast } from '@crefle/web-ui';
import type { InspectionSheet } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useRef } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { HeaderPanel } from './header-panel';
import { NgPanel } from './ng-panel';
import { useSaveHeader, useSaveNgs, useSaveStep } from './sheet-queries';
import { StepPanel } from './step-panel';

const t = messages.inspectionSheetEntry;

export interface SheetEntryProps {
  sheet: InspectionSheet;
  version: number;
  onReload: () => void;
}

export const SheetEntry = ({ sheet, version, onReload }: SheetEntryProps) => {
  const toast = useToast();
  const id = sheet.inspectionSheetId;
  const saveHeader = useSaveHeader(id, () =>
    toast.show({ variant: 'success', description: t.header.saved }),
  );
  const draftSave = useRef(false);
  const saveStep = useSaveStep(id, () =>
    toast.show({
      variant: 'success',
      description: draftSave.current ? t.step.draftSaved : messages.common.saved,
    }),
  );
  const saveNgs = useSaveNgs(id, () => toast.show({ variant: 'success', description: t.ng.saved }));
  const disabled = sheet.statusCode === 'COMPLETED';

  return (
    <div className="inspection-sheet-entry">
      <SaveErrorBanner
        error={saveHeader.error ?? saveStep.error ?? saveNgs.error}
        onReload={onReload}
      />
      <HeaderPanel
        key={`header-${version}`}
        sheet={sheet}
        disabled={disabled}
        isSaving={saveHeader.isSaving}
        onSave={saveHeader.write}
      />
      <StepPanel
        steps={sheet.steps}
        disabled={disabled}
        isSaving={saveStep.isSaving}
        onSave={(variables) => {
          draftSave.current = variables.body.firstJudgmentCode === undefined;
          saveStep.write(variables);
        }}
      />
      <NgPanel
        key={`ngs-${version}`}
        sheet={sheet}
        disabled={disabled}
        isSaving={saveNgs.isSaving}
        onSave={saveNgs.write}
      />
    </div>
  );
};
