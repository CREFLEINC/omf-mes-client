import type {
  InspectionSheetLayoutCode,
  InspectionSheetLotSlot,
  InspectionSheetMethodCode,
  InspectionSheetStepCode,
  InspectionSheetTemplate,
  InspectionSheetTemplateUpdate,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { ko, vi } from '@omf-mes/i18n/locales';

const t = messages.inspectionSheetTemplate;

export const LAYOUT_STEPS: Record<InspectionSheetLayoutCode, readonly InspectionSheetStepCode[]> = {
  OP: ['PROCESS_1', 'PROCESS_2', 'PROCESS_3', 'PROCESS_4', 'PROCESS_5', 'SHIPMENT', 'CROSS_CHECK'],
  PP: ['PROCESS_1', 'PROCESS_2', 'PROCESS_3', 'SHIPMENT', 'CROSS_CHECK', 'SAMPLING'],
};

export const LOT_SLOTS: readonly InspectionSheetLotSlot[] = ['PCB', 'SD', 'STAPLE'];

export interface ItemDraft {
  key: string;
  checkItemCode: string;
  nameKo: string;
  nameVi: string;
  methodCode: InspectionSheetMethodCode;
}

export interface StepDraft {
  stepCode: InspectionSheetStepCode;
  enabled: boolean;
  nameKo: string;
  nameVi: string;
  signRequired: boolean;
  items: ItemDraft[];
}

export interface LotSourceDraft {
  slotCode: InspectionSheetLotSlot;
  itemId: number;
  label: string;
}

export interface TemplateDraft {
  templateCode: string;
  templateName: string;
  itemId: number | null;
  itemLabel: string;
  businessUnitId: number | null;
  formLayoutCode: InspectionSheetLayoutCode;
  materialText: string;
  structureText: string;
  rohsFlag: boolean;
  productNameText: string;
  powerText: string;
  motorText: string;
  remarks: string;
  lotSources: LotSourceDraft[];
  steps: StepDraft[];
}

let keySeed = 0;
export const nextKey = (): string => `row-${(keySeed += 1)}`;

export const layoutSteps = (
  layout: InspectionSheetLayoutCode,
  kept: readonly StepDraft[] = [],
): StepDraft[] =>
  LAYOUT_STEPS[layout].map(
    (stepCode) =>
      kept.find((step) => step.stepCode === stepCode) ?? {
        stepCode,
        enabled: false,
        nameKo: ko.inspectionSheetTemplate.steps[stepCode] ?? stepCode,
        nameVi: vi.inspectionSheetTemplate.steps[stepCode] ?? '',
        signRequired: true,
        items: [],
      },
  );

export const DEFAULT_MATERIAL_TEXT =
  '프레임 및 기타 금속 부품은 통상 상태에서 위험하지 않은 재료를 사용하고 방청 처리함';

export const emptyDraft = (businessUnitId: number | null): TemplateDraft => ({
  templateCode: '',
  templateName: '',
  itemId: null,
  itemLabel: '',
  businessUnitId,
  formLayoutCode: 'OP',
  materialText: DEFAULT_MATERIAL_TEXT,
  structureText: '',
  rohsFlag: true,
  productNameText: '',
  powerText: '',
  motorText: '',
  remarks: '',
  lotSources: [],
  steps: layoutSteps('OP').map((step) =>
    step.stepCode === 'PROCESS_1' ? { ...step, enabled: true } : step,
  ),
});

export const toDraft = (template: InspectionSheetTemplate): TemplateDraft => {
  const saved: StepDraft[] = (template.steps ?? []).map((step) => ({
    stepCode: step.stepCode,
    enabled: true,
    nameKo: step.nameKo,
    nameVi: step.nameVi ?? '',
    signRequired: step.signRequired,
    items: step.items.map((item) => ({
      key: nextKey(),
      checkItemCode: item.checkItemCode,
      nameKo: item.nameKo,
      nameVi: item.nameVi ?? '',
      methodCode: item.methodCode,
    })),
  }));
  return {
    templateCode: template.templateCode ?? '',
    templateName: template.templateName ?? '',
    itemId: template.itemId,
    itemLabel: `${template.itemName} (${template.itemCode})`,
    businessUnitId: template.businessUnitId,
    formLayoutCode: template.formLayoutCode,
    materialText: template.materialText ?? '',
    structureText: template.structureText ?? '',
    rohsFlag: template.rohsFlag,
    productNameText: template.productNameText ?? '',
    powerText: template.powerText ?? '',
    motorText: template.motorText ?? '',
    remarks: template.remarks ?? '',
    lotSources: (template.lotSources ?? []).map((source) => ({
      slotCode: source.slotCode,
      itemId: source.itemId,
      label: `${source.itemName} (${source.itemCode})`,
    })),
    steps: layoutSteps(template.formLayoutCode, saved),
  };
};

const text = (value: string): string | null => (value.trim() === '' ? null : value.trim());

export const toBody = (draft: TemplateDraft): InspectionSheetTemplateUpdate => {
  const pp = draft.formLayoutCode === 'PP';
  const templateCode = text(draft.templateCode);
  const templateName = text(draft.templateName);
  return {
    ...(templateCode === null ? {} : { templateCode }),
    ...(templateName === null ? {} : { templateName }),
    materialText: text(draft.materialText),
    structureText: text(draft.structureText),
    rohsFlag: draft.rohsFlag,
    productNameText: pp ? text(draft.productNameText) : null,
    powerText: pp ? text(draft.powerText) : null,
    motorText: pp ? text(draft.motorText) : null,
    remarks: text(draft.remarks),
    lotSources: draft.lotSources.map(({ slotCode, itemId }) => ({ slotCode, itemId })),
    steps: draft.steps
      .filter((step) => step.enabled)
      .map((step) => ({
        stepCode: step.stepCode,
        nameKo: step.nameKo.trim(),
        nameVi: text(step.nameVi),
        signRequired: step.signRequired,
        items: step.items.map((item) => ({
          checkItemCode: item.checkItemCode.trim(),
          nameKo: item.nameKo.trim(),
          nameVi: text(item.nameVi),
          methodCode: item.methodCode,
        })),
      })),
  };
};

export const validateDraft = (draft: TemplateDraft): Record<string, string> => {
  const errors: Record<string, string> = {};
  if (draft.itemId === null) errors.item = t.editor.noModel;
  const enabled = draft.steps.filter((step) => step.enabled);
  if (enabled.length === 0) errors.steps = t.validation.noStep;
  for (const step of enabled) {
    if (step.nameKo.trim() === '') errors[`${step.stepCode}.name`] = t.validation.stepName;
    for (const item of step.items) {
      if (item.checkItemCode.trim() === '') errors[`${item.key}.code`] = t.validation.itemCode;
      if (item.nameKo.trim() === '') errors[`${item.key}.name`] = t.validation.itemName;
    }
  }
  return errors;
};

export interface StructureParts {
  w: string;
  d: string;
  h: string;
  weight: string;
}

const STRUCTURE_PATTERN =
  /^(?:W\s*(\d*\.?\d*)\s*[×xX*]\s*D\s*(\d*\.?\d*)\s*[×xX*]\s*H\s*(\d*\.?\d*)\s*mm)?\s*\/?\s*(?:(\d+\.?\d*)\s*kg)?$/i;

export const composeStructure = ({ w, d, h, weight }: StructureParts): string => {
  const size =
    w.trim() || d.trim() || h.trim() ? `W ${w.trim()} × D ${d.trim()} × H ${h.trim()} mm` : '';
  const mass = weight.trim() ? `${weight.trim()} kg` : '';
  return [size, mass].filter((part) => part !== '').join(' / ');
};

export const parseStructure = (text: string): StructureParts | null => {
  const match = STRUCTURE_PATTERN.exec(text.trim());
  if (match === null) return null;
  return { w: match[1] ?? '', d: match[2] ?? '', h: match[3] ?? '', weight: match[4] ?? '' };
};
