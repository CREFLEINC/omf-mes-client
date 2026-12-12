import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, type ReactNode } from 'react';

import type { CodeOption } from './options';
import { SelectField } from './select-field';
import type { InspectionItemSpec, InspectionPlan, InspectionPlanVersion } from './types';
import { judgeUnit, type UnitMatch } from './unit-match';

const t = messages.collectionChannel;

const VERSION_STATUS_NAMES: Record<string, string | undefined> = {
  DRAFT: messages.inspectionStandard.values.draft,
  CONFIRMED: messages.inspectionStandard.values.confirmed,
  OBSOLETE: messages.inspectionStandard.values.obsolete,
};
const versionStatusName = (code: string): string =>
  VERSION_STATUS_NAMES[code.trim().toUpperCase()] ?? code;

export interface PickerSlot<TItem> {
  items: TItem[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

export interface ItemPickerProps {
  inspectionItemId: number | null;
  onChangeItem: (inspectionItemId: number | null) => void;
  inspectionPlanId: number | null;
  onChangePlan: (inspectionPlanId: number | null) => void;
  inspectionPlanVersionId: number | null;
  onChangeVersion: (inspectionPlanVersionId: number | null) => void;
  plans: PickerSlot<InspectionPlan>;
  versions: PickerSlot<InspectionPlanVersion>;
  specs: PickerSlot<InspectionItemSpec>;
  channelUnitCode: string;
  uomCodeById: ReadonlyMap<number, string>;
}

export const asOptionValue = (id: number | null): string => (id === null ? '' : String(id));

export const asId = (value: string): number | null => {
  if (value === '') return null;
  const parsed = Number(value);

  return Number.isSafeInteger(parsed) ? parsed : null;
};

const slotNote = (
  slot: PickerSlot<unknown>,
  failedMessage: string,
  emptyMessage?: string,
): string | undefined => {
  if (slot.isError) return failedMessage;
  if (slot.truncated) return t.optionsTruncated;
  if (!slot.isLoading && slot.items.length === 0) return emptyMessage;

  return undefined;
};

const unknownLinkNote = (
  inspectionItemId: number | null,
  pickedSpec: InspectionItemSpec | null,
): string | undefined =>
  inspectionItemId !== null && pickedSpec === null ? t.itemPicker.mappedUnknown : undefined;

const unitSlot = (judgment: UnitMatch): ReactNode => {
  switch (judgment.kind) {
    case 'mismatch':
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning" title={t.unitMatch.mismatchTitle}>
            {t.unitMatch.mismatch(judgment.channelUnitCode, judgment.itemUnitCode)}
          </AlertBanner>
        </div>
      );
    case 'unknown':
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.unitMatch.unknown}</AlertBanner>
        </div>
      );
    case 'match':
    case 'notComparable':
      return null;
  }
};

export const ItemPicker = ({
  inspectionItemId,
  onChangeItem,
  inspectionPlanId,
  onChangePlan,
  inspectionPlanVersionId,
  onChangeVersion,
  plans,
  versions,
  specs,
  channelUnitCode,
  uomCodeById,
}: ItemPickerProps) => {
  const planOptions: CodeOption[] = plans.items.map((plan) => ({
    value: String(plan.inspectionPlanId),
    label: `${plan.inspectionPlanCode} · ${plan.inspectionPlanName}`,
  }));

  const versionOptions: CodeOption[] = versions.items.map((version) => ({
    value: String(version.inspectionPlanVersionId),
    label: t.itemPicker.versionOption(version.planVersion, versionStatusName(version.statusCode)),
  }));

  const itemOptions: CodeOption[] = specs.items.map((spec) => ({
    value: String(spec.inspectionItemSpecId),
    label: `${spec.inspectionItemCode} · ${spec.inspectionItemName}`,
  }));

  const pickedSpec =
    specs.items.find((spec) => spec.inspectionItemSpecId === inspectionItemId) ?? null;

  const versionSelectId = useId();
  const itemSelectId = useId();
  const pendingFocusId = useRef<string | null>(null);

  useEffect(() => {
    const targetId = pendingFocusId.current;
    if (targetId === null) return;
    const target = document.getElementById(targetId);
    if (target === null) return;
    pendingFocusId.current = null;
    target.focus();
  });

  const changePlan = (nextPlanId: number | null): void => {
    if (inspectionPlanId === null && nextPlanId !== null) pendingFocusId.current = versionSelectId;
    onChangePlan(nextPlanId);
  };

  const changeVersion = (nextVersionId: number | null): void => {
    if (inspectionPlanVersionId === null && nextVersionId !== null) {
      pendingFocusId.current = itemSelectId;
    }
    onChangeVersion(nextVersionId);
  };

  const showsVersion = inspectionPlanId !== null;
  const showsItem = inspectionPlanVersionId !== null;
  const showsUnmap = inspectionItemId !== null;

  return (
    <div className="form-grid-full" role="group" aria-label={t.itemPicker.legend}>
      {unitSlot(judgeUnit(channelUnitCode, pickedSpec, uomCodeById))}

      <div className="form-grid">
        <SelectField
          label={t.itemPicker.planLabel}
          options={planOptions}
          value={asOptionValue(inspectionPlanId)}
          onChange={(value) => changePlan(asId(value))}
          placeholder={t.itemPicker.planPlaceholder}
          info={t.itemPicker.legendInfo}
          note={
            slotNote(plans, t.itemPicker.plansLoadFailed) ??
            unknownLinkNote(inspectionItemId, pickedSpec)
          }
        />

        {showsVersion ? (
          <SelectField
            id={versionSelectId}
            label={t.itemPicker.versionLabel}
            options={versionOptions}
            value={asOptionValue(inspectionPlanVersionId)}
            onChange={(value) => changeVersion(asId(value))}
            placeholder={t.itemPicker.versionPlaceholder}
            note={slotNote(versions, t.itemPicker.versionsLoadFailed, t.itemPicker.noVersions)}
          />
        ) : (
          <div className="field-cell" aria-hidden="true" />
        )}

        {(showsItem || showsUnmap) &&
          (showsItem ? (
            <SelectField
              id={itemSelectId}
              label={t.itemPicker.itemLabel}
              options={itemOptions}
              value={asOptionValue(inspectionItemId)}
              onChange={(value) => onChangeItem(asId(value))}
              placeholder={t.itemPicker.itemPlaceholder}
              note={slotNote(specs, t.itemPicker.itemsLoadFailed, t.itemPicker.noItems)}
            />
          ) : (
            <div className="field-cell" aria-hidden="true" />
          ))}

        {showsUnmap && (
          <div className="field-cell field-cell-unlabeled">
            <Button variant="outlined" onClick={() => onChangeItem(null)}>
              {t.itemPicker.unmapAction}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
