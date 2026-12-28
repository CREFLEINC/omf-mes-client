import { AlertBanner, Button, Chip, type Column, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { lookupDisplayLabelWithInactive, type LookupSource } from '../../patterns/lookup-display';
import { PageNav } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { useMeasurements } from '../iqc-inspection/queries';
import { xrfValueSummaryOf } from '../parts-iqc-inspection/xrf';
import { XrfResultView, xrfViewPartsOf } from '../parts-iqc-inspection/xrf-result-view';
import { useInspectionMeasurements, type InspectionMeasurement } from './queries';

const t = messages.inspectionResultInsights.measurement;
const tXrf = messages.partsIqcInspection.xrf;

const xrfValueOf = (xrf: NonNullable<InspectionMeasurement['xrf']>): string => {
  const summary = xrfValueSummaryOf(xrf);
  if (summary.kind === 'within') return tXrf.within;
  if (summary.kind === 'missing') return t.unmeasured;
  return summary.elements
    .map((element) => tXrf.exceededValue(element.elementCode, element.contentPpm))
    .join(', ');
};

const measuredValue = (row: InspectionMeasurement): string => {
  if (row.xrf !== undefined) return xrfValueOf(row.xrf);
  if (row.numericValue !== undefined) return String(row.numericValue);
  if (row.textValue !== undefined) return row.textValue;
  if (row.booleanValue !== undefined) return row.booleanValue ? t.booleanTrue : t.booleanFalse;
  return t.unmeasured;
};

interface MeasurementSectionProps {
  inspectionResultId: number;
  itemNames: ReadonlyMap<number, string>;
  judgmentSource: LookupSource;
}

export const MeasurementSection = ({
  inspectionResultId,
  itemNames,
  judgmentSource,
}: MeasurementSectionProps) => {
  const [page, setPage] = useState(1);
  const measurements = useInspectionMeasurements(inspectionResultId, page, '');
  const all = useMeasurements(inspectionResultId);
  const xrfParts = xrfViewPartsOf(
    [],
    all.data ?? [],
    (id) => itemNames.get(id) ?? t.itemNameUnknown,
  );
  const columns: Column<InspectionMeasurement>[] = [
    {
      key: 'item',
      header: t.columns.item,
      render: (row) => {
        const name = itemNames.get(row.inspectionItemSpecId) ?? t.itemNameUnknown;
        return (
          <CutHint className="cut-hint-text" text={name}>
            {name}
          </CutHint>
        );
      },
    },
    { key: 'sampleNo', header: t.columns.sampleNo, align: 'center', width: '72px' },
    {
      key: 'value',
      header: t.columns.value,
      align: 'center',
      width: '96px',
      render: (row) => {
        const value = measuredValue(row);
        return (
          <CutHint className="cut-hint-text" text={value}>
            {value}
          </CutHint>
        );
      },
    },
    {
      key: 'judgmentCode',
      header: t.columns.judgment,
      width: '88px',
      align: 'center',
      render: (row) => (
        <Chip
          variant="status"
          size="sm"
          status={
            row.judgmentCode === 'ACCEPTED'
              ? 'success'
              : row.judgmentCode === 'REJECTED'
                ? 'error'
                : 'warning'
          }
        >
          {lookupDisplayLabelWithInactive(judgmentSource, row.judgmentCode)}
        </Chip>
      ),
    },
    {
      key: 'measuredAt',
      header: t.columns.measuredAt,
      align: 'center',
      width: '144px',
      render: (row) => formatPlantDateTime(row.measuredAt) ?? row.measuredAt,
    },
  ];

  return (
    <section className="measurement-section" aria-label={t.sectionTitle}>
      {(measurements.isPending || measurements.isPlaceholderData) && <SkeletonText lines={3} />}
      {measurements.isError && (
        <AlertBanner
          variant="error"
          title={t.failed}
          action={
            <Button variant="outlined" size="sm" onClick={() => void measurements.refetch()}>
              {t.retryOf(t.retryTarget)}
            </Button>
          }
        />
      )}
      {!measurements.isError &&
        !measurements.isPlaceholderData &&
        measurements.data !== undefined && (
          <>
            <ListTable
              label={t.caption}
              storageKey="omf-mes:inspection-results:columns:measurements"
              scrollX={false}
              columns={columns}
              rows={[...measurements.data.items]}
              getRowId={(row) => String(row.inspectionMeasurementId)}
              empty={<p className="field-note">{t.empty}</p>}
            />
            <div role="group" aria-label={t.pagination}>
              <PageNav
                meta={{
                  page,
                  size: measurements.data.page.size,
                  total: measurements.data.page.total,
                }}
                onChangePage={setPage}
              />
            </div>
            <XrfResultView
              inspectionResultId={inspectionResultId}
              parts={xrfParts}
              measurements={all.data ?? []}
              dense
            />
          </>
        )}
    </section>
  );
};
