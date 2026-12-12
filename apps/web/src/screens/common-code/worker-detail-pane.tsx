import { messages } from '@omf-mes/i18n';
import { Fragment, useId, type ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import type { LookupSource } from '../../patterns/lookup-display';
import { UsageChip } from '../../patterns/usage-chip';
import { lookupLabel } from './code-options';
import type { LookupEntry, Worker } from './types';

const t = messages.commonCode;

export interface WorkerDetailPaneProps {
  worker: Worker;
  businessUnits: LookupSource<LookupEntry>;
  plants: LookupSource<LookupEntry>;
  departments: LookupSource<LookupEntry>;
  headingNote?: ReactNode;
}

type InfoCell = { label: string; value: ReactNode; isKey?: boolean };

const InfoRow = ({ cells }: { cells: [InfoCell, InfoCell] }) => {
  const baseId = useId();

  return (
    <tr>
      {cells.map((cell, index) => (
        <Fragment key={cell.label}>
          <th scope="row" id={`${baseId}-${index}`}>
            {cell.label}
          </th>
          <td
            aria-labelledby={`${baseId}-${index}`}
            className={cell.isKey === true ? 'common-code-info-key' : undefined}
            title={typeof cell.value === 'string' ? cell.value : undefined}
          >
            {cell.value}
          </td>
        </Fragment>
      ))}
    </tr>
  );
};

const orEmptyMark = (value: string): string => (value === '' ? t.values.empty : value);

const statusLabel = (code: string): string => t.worker.values.status[code] ?? orEmptyMark(code);

export const WorkerDetailPane = ({
  worker,
  businessUnits,
  plants,
  departments,
  headingNote = null,
}: WorkerDetailPaneProps) => (
  <section className="pane" aria-label={t.panes.workerDetail}>
    <div className="pane-heading-row users-roles-heading common-code-heading-with-note common-code-heading-wrap">
      <div className="info-label">
        <h3 className="pane-title">{t.panes.workerDetail}</h3>
        <InfoTip text={t.worker.readOnlyNotice} />
      </div>
      {headingNote}
    </div>

    <table className="common-code-info-table">
      <tbody>
        <InfoRow
          cells={[
            { label: t.worker.fields.workerNo, value: orEmptyMark(worker.workerNo), isKey: true },
            { label: t.worker.fields.workerName, value: orEmptyMark(worker.workerName) },
          ]}
        />
        <InfoRow
          cells={[
            {
              label: t.worker.fields.businessUnit,
              value: lookupLabel(businessUnits, worker.businessUnitId),
            },
            { label: t.worker.fields.plant, value: lookupLabel(plants, worker.plantId) },
          ]}
        />
        <InfoRow
          cells={[
            {
              label: t.worker.fields.department,
              value: lookupLabel(departments, worker.departmentId),
            },
            { label: t.worker.fields.status, value: statusLabel(worker.statusCode) },
          ]}
        />
        <InfoRow
          cells={[
            {
              label: t.worker.fields.appUser,
              value:
                worker.appUserId === null || worker.appUserId === undefined
                  ? t.worker.values.appUserNotLinked
                  : t.worker.values.appUserLinked,
            },
            {
              label: t.worker.fields.isActive,
              value: <UsageChip isActive={worker.isActive} />,
            },
          ]}
        />
      </tbody>
    </table>
  </section>
);
