import { EmptyState, Icon, Table, type Column } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { useClientPage } from '../../patterns/client-page';
import { PageNav } from '../../patterns/page-nav';
import { useOqcSerialRecords } from './queries';
import { formatDateTime } from './types';

type OqcSerialRecord = components['schemas']['OqcSerialRecord'];

const t = messages.oqcInspection.serials;

const columns: Column<OqcSerialRecord>[] = [
  { key: 'serialNo', header: t.recordColumns.serialNo, width: '168px', align: 'center' },
  { key: 'lotNo', header: t.recordColumns.lotNo, align: 'center' },
  { key: 'firstJudgmentCode', header: t.recordColumns.first, width: '96px', align: 'center' },
  { key: 'finalJudgmentCode', header: t.recordColumns.final, width: '96px', align: 'center' },
  {
    key: 'inspectionRound',
    header: t.recordColumns.round,
    align: 'center',
    width: '96px',
    render: (row) => (row.inspectionRound === undefined ? '' : t.round(row.inspectionRound)),
  },
  {
    key: 'inspectorName',
    header: t.recordColumns.inspector,
    align: 'center',
    render: (row) => row.inspectorName ?? '',
  },
  {
    key: 'inspectedAt',
    header: t.recordColumns.inspectedAt,
    align: 'center',
    render: (row) => formatDateTime(row.inspectedAt),
  },
];

export const SerialRecords = ({ inspectionRequestId }: { inspectionRequestId: number }) => {
  const records = useOqcSerialRecords(inspectionRequestId, true);
  const paging = useClientPage(records.data ?? []);

  return (
    <section className="oqc-inspection-records" aria-label={t.recordHeading}>
      {records.isError ? (
        <p className="field-note">{t.recordFailed}</p>
      ) : records.isPending ? (
        <p className="field-note">{t.recordLoading}</p>
      ) : (
        <>
          <div className="oqc-inspection-serial-box-table">
            <Table
              caption={<span className="oqc-inspection-visually-hidden">{t.recordHeading}</span>}
              density="compact"
              columns={columns}
              rows={paging.rows}
              getRowId={(row) => String(row.serialNumberId)}
              empty={
                <EmptyState
                  size="sm"
                  icon={<Icon name="assignment" size={32} />}
                  title={t.recordEmpty}
                  description={t.recordEmptyDescription}
                />
              }
            />
          </div>
          <PageNav {...paging.nav} />
        </>
      )}
    </section>
  );
};
