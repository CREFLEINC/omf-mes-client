import { AlertBanner, Button, Chip, type Column, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { lookupDisplayLabelWithInactive, type LookupSource } from '../../patterns/lookup-display';
import { PageNav } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { type StatusWord, statusWord } from '../../patterns/status-words';
import { OVERALL_JUDGMENT_WORDS } from './lookups';
import { useInspectionMeasurements, type InspectionMeasurement } from './queries';

const t = messages.inspectionResultInsights.measurement;

export const MEASURED_WORDS: Record<'yes' | 'no' | 'unmeasured', StatusWord> = {
  yes: 'Y',
  no: 'N',
  unmeasured: 'None',
};

const measuredValue = (row: InspectionMeasurement): string => {
  if (row.numericValue !== undefined) return String(row.numericValue);
  if (row.textValue !== undefined) return row.textValue;
  if (row.booleanValue !== undefined) return MEASURED_WORDS[row.booleanValue ? 'yes' : 'no'];
  return MEASURED_WORDS.unmeasured;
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
    { key: 'sampleNo', header: t.columns.sampleNo, align: 'end', width: '72px' },
    {
      key: 'value',
      header: t.columns.value,
      align: 'end',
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
      align: 'center',
      width: '88px',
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
          {statusWord(
            OVERALL_JUDGMENT_WORDS,
            row.judgmentCode,
            lookupDisplayLabelWithInactive(judgmentSource, row.judgmentCode),
          )}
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
          </>
        )}
    </section>
  );
};
