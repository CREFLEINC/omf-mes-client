import type { components } from '@omf-mes/api-client';
import { useEffect, useRef, useState } from 'react';

import { WebItemTable } from '../pqc-panel/web-item-table';
import { useRoundMeasurements } from '../pqc-panel/queries';
import {
  CODE_GROUPS as PQC_CODE_GROUPS,
  toCodeOptions as toItemCodeOptions,
} from '../pqc-inspection/code-options';
import {
  DATA_TYPES as ITEM_DATA_TYPES,
  EMPTY_MEASUREMENT_DRAFT,
  hasValueError,
  toMeasurementDrafts,
  toMeasurementInputs,
  withJudgment,
  withMeasuredValue,
  type MeasurementDrafts,
} from '../pqc-inspection/measurement-draft';
import { toMeasurementRows } from '../pqc-inspection/measurement-rows';
import { useInspectionItemSpecs } from '../pqc-inspection/queries';
import { xrfFormOf, xrfMeasurementsOf, xrfPartsOfSpecs } from '../parts-iqc-inspection/xrf';
import { useCodeValues } from './queries';
import { useUomLookup } from './uom-lookup';

type MeasurementInput = components['schemas']['InspectionMeasurementInput'];

export const useShipmentMeasurements = ({
  planVersionId,
  resultId,
  resetKey,
  isCheckedPerItem = false,
}: {
  planVersionId: number | null | undefined;
  resultId: number | null;
  resetKey: string;
  isCheckedPerItem?: boolean;
}) => {
  const versionId = planVersionId ?? null;
  const specs = useInspectionItemSpecs(versionId);
  const saved = useRoundMeasurements(resultId);
  const rows = toMeasurementRows(
    specs.data ?? [],
    resultId === null ? [] : (saved.data ?? []),
  ).filter(
    (row) =>
      !isCheckedPerItem || row.sampleNo === 1 || row.dataTypeCode === ITEM_DATA_TYPES.numeric,
  );
  const xrfParts = xrfPartsOfSpecs(specs.data ?? []);
  const savedXrf = xrfFormOf(resultId === null ? [] : (saved.data ?? []));
  const judgmentOptions = toItemCodeOptions(
    useCodeValues(PQC_CODE_GROUPS.measurementJudgment).data ?? [],
  );
  const [drafts, setDrafts] = useState<MeasurementDrafts>({});

  const ready = resultId === null || saved.isSuccess;
  const key = ready
    ? `${resetKey}#${rows.map((row) => row.key).join('|')}#${String(resultId)}`
    : null;
  const restored = useRef<string | null>(null);
  useEffect(() => {
    if (key === null || restored.current === key) return;
    restored.current = key;
    setDrafts(toMeasurementDrafts(rows));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const rowOf = (rowKey: string) => rows.find((row) => row.key === rowKey);

  return {
    hasPlan: versionId !== null,
    specs: specs.data ?? [],
    rows,
    xrfPartCount: xrfParts.length,
    drafts,
    pasteDrafts: (next: MeasurementDrafts) => setDrafts(next),
    judgmentOptions,
    isLoading: specs.isLoading,
    loadError: specs.isError ? specs.error : null,
    retry: () => {
      void specs.refetch();
    },
    hasError: hasValueError(rows, drafts),
    changeValue: (rowKey: string, value: string) =>
      setDrafts((current) => ({
        ...current,
        [rowKey]: withMeasuredValue(
          rowOf(rowKey),
          current[rowKey] ?? EMPTY_MEASUREMENT_DRAFT,
          value,
        ),
      })),
    changeJudgment: (rowKey: string, judgment: string) =>
      setDrafts((current) => ({
        ...current,
        [rowKey]: withJudgment(rowOf(rowKey), current[rowKey] ?? EMPTY_MEASUREMENT_DRAFT, judgment),
      })),
    inputs: (measuredAt: string): MeasurementInput[] | undefined => {
      if (versionId === null || !specs.isSuccess || !ready) return undefined;
      const kept = xrfMeasurementsOf(xrfParts, savedXrf, measuredAt);
      if (rows.length === 0 && kept.length === 0) return undefined;
      return [...toMeasurementInputs(rows, drafts, measuredAt), ...kept];
    },
  };
};

export type ShipmentMeasurements = ReturnType<typeof useShipmentMeasurements>;

export const ShipmentMeasurementSection = ({
  form,
  locked,
  visibleRows,
  onValueFocus,
  onValueEnter,
  targetKey,
}: {
  form: ShipmentMeasurements;
  locked: boolean;
  visibleRows?: ShipmentMeasurements['rows'];
  onValueFocus?: (key: string) => void;
  onValueEnter?: (key: string) => void;
  targetKey?: string | null;
}) => {
  const uoms = useUomLookup();
  if (!form.hasPlan) return null;
  if (form.rows.length === 0 && form.xrfPartCount > 0 && !form.isLoading) return null;

  return (
    <div className="oqc-shipment-measurements">
      <WebItemTable
        rows={form.rows}
        drafts={form.drafts}
        onValueChange={form.changeValue}
        onPasteDrafts={form.pasteDrafts}
        onJudgmentChange={form.changeJudgment}
        judgmentOptions={form.judgmentOptions}
        uomCodeOf={(uomId) => uoms.codeOf(uomId ?? undefined)}
        isLoading={form.isLoading}
        isLocked={locked}
        visibleRows={visibleRows}
        onValueFocus={onValueFocus}
        onValueEnter={onValueEnter}
        targetKey={targetKey}
      />
    </div>
  );
};
