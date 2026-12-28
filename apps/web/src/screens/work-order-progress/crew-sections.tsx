import { AlertBanner, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoGroupTitle, InfoTable } from '../../patterns/info-facts';
import { formatPlantDateTime } from '../../patterns/plant-time';
import {
  QTY_KEYS,
  type CrewRoleLabel,
  type DefectTypeRow,
  type ParticipantRow,
  type QtyKey,
  type WorkerResultRow,
} from './crew-model';
import type { WorkOrderCrew } from './queries';

const t = messages.workOrderProgress.detail;
const blank = messages.workOrderProgress.list.blank;

const timeText = (value: string | null): string =>
  value === null ? blank : (formatPlantDateTime(value) ?? value);

const workerText = (row: {
  workerId: number;
  workerNo: string | null;
  workerName: string | null;
}) =>
  row.workerName !== null && row.workerNo !== null
    ? t.workerLabel(row.workerName, row.workerNo)
    : (row.workerName ?? row.workerNo ?? t.unknownWorker);

const roleText = (role: CrewRoleLabel): string => t.roles[role];

const minutesText = (minutes: number | null): string =>
  minutes === null ? blank : String(Math.round(minutes * 100) / 100);

const participantColumns: Column<ParticipantRow>[] = [
  { key: 'worker', header: t.sessions.columns.worker, align: 'center', render: workerText },
  {
    key: 'role',
    header: t.sessions.columns.role,
    align: 'center',
    width: '64px',
    render: (row) => roleText(row.role),
  },
  {
    key: 'joinedAt',
    header: t.sessions.columns.joinedAt,
    align: 'center',
    width: '140px',
    render: (row) => timeText(row.joinedAt),
  },
  {
    key: 'leftAt',
    header: t.sessions.columns.leftAt,
    align: 'center',
    width: '140px',
    render: (row) => timeText(row.leftAt),
  },
  {
    key: 'minutes',
    header: t.sessions.columns.minutes,
    align: 'center',
    width: '110px',
    render: (row) => minutesText(row.participatedMinutes),
  },
];

const defectTypeColumns: Column<DefectTypeRow>[] = [
  {
    key: 'type',
    header: t.defectTypes.columns.type,
    align: 'center',
    render: (row) => row.label ?? t.defectTypes.untyped,
  },
  {
    key: 'qty',
    header: t.defectTypes.columns.qty,
    align: 'center',
    width: '96px',
    render: (row) => row.qty.toLocaleString('ko-KR'),
  },
];

const shownQtyKeys = (rows: readonly WorkerResultRow[]): QtyKey[] =>
  QTY_KEYS.filter(
    (key) => key === 'goodQty' || key === 'defectQty' || rows.some((row) => row[key] !== 0),
  );

export interface CrewSectionsProps {
  crew: WorkOrderCrew | undefined;
  isLoading: boolean;
  isError: boolean;
  show?: 'all' | 'results' | 'defects';
}

export const CrewSections = ({ crew, isLoading, isError, show = 'all' }: CrewSectionsProps) => {
  if (isLoading) return <p role="status">{t.crewLoading}</p>;
  if (isError || crew === undefined) {
    return (
      <div className="banner-slot">
        <AlertBanner variant="error">{t.crewLoadError}</AlertBanner>
      </div>
    );
  }

  const resultColumns: Column<WorkerResultRow>[] = [
    { key: 'worker', header: t.workerResults.columns.worker, align: 'center', render: workerText },
    {
      key: 'role',
      header: t.workerResults.columns.role,
      align: 'center',
      width: '64px',
      render: (row) => roleText(row.role),
    },
    ...shownQtyKeys(crew.workerResults).map((key): Column<WorkerResultRow> => ({
      key,
      header: t.workerResults.columns[key],
      align: 'center',
      width: '88px',
      render: (row) => row[key].toLocaleString('ko-KR'),
    })),
  ];

  const workerResults = (
    <section className="work-order-progress-crew" aria-label={t.workerResults.heading}>
      {crew.workerResults.length === 0 ? (
        <>
          <InfoGroupTitle>{t.workerResults.heading}</InfoGroupTitle>
          <p className="field-note">{t.workerResults.empty}</p>
        </>
      ) : (
        <InfoTable
          title={t.workerResults.heading}
          storageKey="omf-mes:work-order-progress:columns:crew-results"
          columns={resultColumns}
          rows={crew.workerResults}
          getRowId={(row) => String(row.workerId)}
          emptyTitle={t.workerResults.empty}
        />
      )}
    </section>
  );
  const defectTypes = (
    <section className="work-order-progress-crew" aria-label={t.defectTypes.heading}>
      {crew.defectTypes.length === 0 ? (
        <>
          <InfoGroupTitle>{t.defectTypes.heading}</InfoGroupTitle>
          <p className="field-note">{t.defectTypes.empty}</p>
        </>
      ) : (
        <InfoTable
          title={t.defectTypes.heading}
          storageKey="omf-mes:work-order-progress:columns:crew-defects"
          columns={defectTypeColumns}
          rows={crew.defectTypes}
          getRowId={(row) => (row.defectCodeId === null ? 'untyped' : String(row.defectCodeId))}
          emptyTitle={t.defectTypes.empty}
        />
      )}
    </section>
  );

  if (show === 'defects') {
    return (
      <>
        {crew.resultsTruncated && (
          <div className="banner-slot">
            <AlertBanner variant="warning">{t.resultsTruncated}</AlertBanner>
          </div>
        )}
        {defectTypes}
      </>
    );
  }

  const sessions = (
    <section className="work-order-progress-crew" aria-label={t.sessions.heading}>
      {(show === 'all' || crew.sessions.length === 0) && (
        <InfoGroupTitle>{t.sessions.heading}</InfoGroupTitle>
      )}
      {crew.sessions.length === 0 ? (
        <p className="field-note">{t.sessions.empty}</p>
      ) : (
        crew.sessions.map((session) => (
          <section
            key={session.workSessionId}
            className="work-order-progress-session"
            aria-label={t.sessions.session(session.sessionNo)}
          >
            <InfoTable
              title={t.sessions.session(session.sessionNo)}
              note={t.sessions.range(
                timeText(session.startedAt),
                session.endedAt === null ? t.sessions.ongoing : timeText(session.endedAt),
              )}
              storageKey="omf-mes:work-order-progress:columns:crew-session"
              columns={participantColumns}
              rows={session.participants}
              getRowId={(row) => String(row.workSessionWorkerId)}
              emptyTitle={t.sessions.noParticipants}
            />
          </section>
        ))
      )}
    </section>
  );

  return (
    <>
      {crew.sessionsTruncated && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.sessionsTruncated}</AlertBanner>
        </div>
      )}
      {crew.resultsTruncated && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.resultsTruncated}</AlertBanner>
        </div>
      )}

      {show === 'results' ? (
        <div className="work-order-progress-tab-pair">
          {sessions}
          {workerResults}
        </div>
      ) : (
        <>
          {sessions}
          <div className="work-order-progress-crew-pair">
            {workerResults}
            {defectTypes}
          </div>
        </>
      )}
    </>
  );
};
