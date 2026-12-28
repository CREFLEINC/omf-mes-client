import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { PcLoadFailed, PcSection } from '../../patterns/pop-pc';
import type { ShipmentMeasurements } from '../oqc-inspection/shipment-measurements';
import { useUomLookup } from '../oqc-inspection/uom-lookup';
import type { ItemJudgment } from '../parts-iqc-inspection/judgment';
import { MeasurementTable } from '../parts-iqc-inspection/measurement-table';
import { standsAutomatically } from '../pqc-inspection/auto-judgment';
import { DATA_TYPES, isValueInvalid } from '../pqc-inspection/measurement-draft';
import type { MeasurementRow } from '../pqc-inspection/measurement-rows';
import { itemProgressOf } from './item-table';

type ItemSpec = components['schemas']['InspectionItemSpec'];

const t = messages.popOqcInspection;
const items = messages.pqcInspectionRegister.web.items;

const rowKeyOf = (itemId: number, sample: number): string =>
  `${String(itemId)}-${String(sample + 1)}`;

const judgmentOf = (code: string | undefined): ItemJudgment =>
  code === 'ACCEPTED' || code === 'REJECTED' ? code : null;

const tableInputOf = ({ specs, rows, drafts }: ShipmentMeasurements) => {
  const dimensions: ItemSpec[] = [];
  const checkItems: ItemSpec[] = [];
  const values: Record<number, string[]> = {};
  const texts: Record<number, string> = {};
  const judgments: Record<number, ItemJudgment> = {};

  for (const row of rows.filter((each) => each.sampleNo === 1)) {
    const id = row.inspectionItemSpecId;
    const spec = specs.find((each) => each.inspectionItemSpecId === id);
    if (spec === undefined) continue;
    const first = drafts[row.key];

    judgments[id] = judgmentOf(first?.judgment);
    if (row.dataTypeCode === DATA_TYPES.numeric) {
      dimensions.push({
        ...spec,
        measurementCount: row.sampleCount,
        automaticJudgment: standsAutomatically(row),
      });
      values[id] = Array.from(
        { length: row.sampleCount },
        (_, sample) => drafts[rowKeyOf(id, sample)]?.value ?? '',
      );
    } else {
      checkItems.push(spec);
      texts[id] = first?.value ?? '';
    }
  }

  return { items: dimensions, checkItems, values, texts, judgments };
};

export const missingItemCountOf = ({ rows, drafts }: ShipmentMeasurements): number =>
  new Set(
    rows
      .filter((row) => row.required && (drafts[row.key]?.judgment ?? '') === '')
      .map((row) => row.inspectionItemSpecId),
  ).size;

const emptyOf = (form: ShipmentMeasurements): ReactNode => {
  if (!form.hasPlan) return messages.oqcInspection.shipment.drawer.noPlan;
  if (form.isLoading) return messages.pqcInspection.measurements.loading;
  if (form.loadError !== null) {
    return <PcLoadFailed title={t.pc.itemsFailed} retryLabel={t.pc.retry} onRetry={form.retry} />;
  }

  return form.xrfPartCount > 0
    ? messages.partsIqcInspection.xrf.onWeb(form.xrfPartCount)
    : messages.pqcInspection.measurements.noItems;
};

const ItemTable = ({ form, isLocked }: { form: ShipmentMeasurements; isLocked: boolean }) => {
  const uoms = useUomLookup();
  const rowOf = (itemId: number, sample: number): MeasurementRow | undefined =>
    form.rows.find((row) => row.key === rowKeyOf(itemId, sample));
  const isInvalidCell = (itemId: number, sample: number): boolean => {
    const row = rowOf(itemId, sample);
    const draft = row === undefined ? undefined : form.drafts[row.key];

    return row !== undefined && draft !== undefined && isValueInvalid(row, draft);
  };

  return (
    <MeasurementTable
      {...tableInputOf(form)}
      uomCodeOf={uoms.codeOf}
      versionAcceptance={null}
      disabled={isLocked}
      isInvalidCell={isInvalidCell}
      onChange={(itemId, sample, text) => {
        form.changeValue(rowKeyOf(itemId, sample), text);
      }}
      onText={(item, text) => {
        form.changeValue(rowKeyOf(item.inspectionItemSpecId, 0), text);
      }}
      onPasteValues={(edits) => {
        for (const { itemId, sample, text } of edits) {
          form.changeValue(rowKeyOf(itemId, sample ?? 0), text);
        }
      }}
      onJudge={(itemId, judgment) => {
        for (const row of form.rows) {
          if (row.inspectionItemSpecId === itemId) form.changeJudgment(row.key, judgment ?? '');
        }
      }}
    />
  );
};

export const PcItemSection = ({
  form,
  isLocked,
  head,
}: {
  form: ShipmentMeasurements;
  isLocked: boolean;
  head?: ReactNode;
}) => {
  const progress = itemProgressOf(form);

  return (
    <PcSection
      title={items.heading}
      head={
        <>
          {progress.total === 0 ? null : (
            <span className="psi-note">{items.progress(progress.judged, progress.total)}</span>
          )}
          {head}
        </>
      }
    >
      {form.rows.length === 0 ? (
        <div className="psi-grid-empty oqc-pc-empty" aria-busy={form.isLoading || undefined}>
          {emptyOf(form)}
        </div>
      ) : (
        <div
          className="oqc-pc-items"
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') event.preventDefault();
          }}
        >
          <ItemTable form={form} isLocked={isLocked} />
        </div>
      )}
    </PcSection>
  );
};
